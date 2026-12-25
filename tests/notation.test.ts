import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Ai, Level } from '../src/engine/ai';
import { END_FEW, END_STUCK, Engine, Phase, type Side } from '../src/engine/engine';
import { fillHands, PRESETS, type RuleSpec } from '../src/engine/rules';
import { findCode, LONGEST, NotationError, pack, read, replay, SAMPLE, turnsOf, unpack, write, type Game } from '../src/game/notation';
import { Review } from '../src/game/review';
import { person, type Ending, type Seat } from '../src/game/store';

const engine = new Engine(new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url))));

/** Repeatable random numbers from 0 to n - 1. */
function dice(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return (s >> 12) % n;
  };
}

/** Any rules the engine takes, sensible or not. */
function madeUp(seed: number, most = 8): RuleSpec {
  const roll = dice(seed * 77 + 5);
  const [cols, rows] = [3 + roll(most - 2), 3 + roll(most - 2)];
  const r = fillHands({
    ...{ cols, rows, hand: [0, 0], centerFirst: roll(2), noCorners: roll(2), placeMode: roll(4), press: roll(3) },
    ...{ pressBonus: roll(2), pressFirst: roll(3), moveFirst: roll(3), slide: roll(2), palace: roll(2), square: roll(4) },
    ...{ lineEdge: roll(10), lineInner: roll(10), diag: Array.from({ length: 6 }, () => roll(10)), tigerBig: roll(5), tigerSmall: roll(4) },
    ...{ protect: roll(3), loseBelow: 1 + roll(5), stuck: roll(3), quiet: roll(31), quietResult: roll(3), repeat: roll(3), surround: roll(2) },
  });
  if (roll(3) === 0) r.hand = [1 + roll(r.hand[0]), 1 + roll(r.hand[1])];
  return r;
}

const SEATS: Seat[] = [{ kind: 'human' }, { kind: 'remote', name: '王二' }, { kind: 'remote', name: 'Anne-Marie 😀' }, { kind: 'remote', name: '' }];

/** A game played at random, and ended by the rules or by the players. */
function play(rule: RuleSpec, ruleId: string | null, seed: number): Game {
  const roll = dice(seed);
  const seat = (): Seat => (roll(2) ? { kind: 'ai', level: (1 + roll(6)) as Level } : SEATS[roll(SEATS.length)]);
  const actions: number[] = [];
  const least = 1 + roll(150);
  let start: number[] | undefined;
  engine.setRule(rule);
  if (roll(5) === 0) {
    for (let i = roll(30); i > 0 && engine.actions().length; i--) engine.apply(engine.actions()[0]);
    if (engine.view().phase !== Phase.Over) start = [...engine.save()];
    else engine.reset();
  }
  while (actions.length < (seed % 2 ? least : 3000)) {
    const legal = engine.actions();
    if (!legal.length) break;
    const gains = legal.filter((a) => engine.gain(a));
    const from = gains.length && roll(3) ? gains : legal;
    const a = from[roll(from.length)];
    engine.apply(a);
    actions.push(a);
  }
  const v = engine.view();
  const how = (['resign', 'time', 'slow', 'agreed', 'open'] as Ending[])[roll(5)];
  // Two people with names sat at one device: whoever plays with somebody elsewhere is "me".
  const seats = [seat(), seat()].map((s, _, all) => (s.kind === 'remote' && all.every((x) => x.kind === 'remote') ? person(s.name) : s)) as [Seat, Seat];
  return {
    setup: { ruleId, rule, seats, clock: null },
    start,
    actions,
    result:
      v.phase === Phase.Over
        ? { winner: v.winner as Side | 2, how: v.end === END_FEW ? 'few' : v.end === END_STUCK ? 'stuck' : 'quiet' }
        : { winner: how === 'agreed' || how === 'open' ? 2 : (roll(2) as Side), how },
    date: roll(4) ? new Date(2020 + roll(9), roll(12), 1 + roll(28), roll(24), roll(60)).getTime() : 0,
  };
}

const noon = (ms: number) => (ms ? new Date(ms).setHours(12, 0, 0, 0) : 0);

/** The game comes back from its text in both languages, and from its code. */
function expectKept(g: Game) {
  for (const lang of ['zh', 'en'] as const) expect(read(engine, write(engine, g, lang))).toEqual(g);
  const code = pack(engine, g);
  expect(code).toMatch(/^P[0-9A-Za-z]+$/);
  expect(unpack(engine, code)).toEqual({ ...g, date: noon(g.date) });
  return code;
}

describe('a game written down', () => {
  it.each(PRESETS.map((p) => [p.id, p.engine] as const))('is the same game when read again: %s', (id, rule) => {
    for (let seed = 1; seed <= 24; seed++) expectKept(play(rule, id, seed));
  });

  it('is the same game with any rules of our own', () => {
    let played = 0;
    for (let seed = 1; seed <= 240; seed++) {
      const g = play(madeUp(seed), null, seed);
      if (!g.actions.length) continue;
      expectKept(g);
      played++;
    }
    expect(played).toBeGreaterThan(200);
  });

  it('is the same game on boards of up to fifteen lines each way', () => {
    const sizes = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const g = play(madeUp(seed, 15), null, seed);
      if (!g.actions.length) continue;
      expect(expectKept(g).length).toBeLessThan(4000);
      sizes.add(g.setup.rule.cols * g.setup.rule.rows);
    }
    expect(Math.max(...sizes)).toBeGreaterThan(180);
  });

  it('says so if its rules are from a version that knows more of them', () => {
    // The first number in a link is the rule set, one of 32.
    const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    expect(() => unpack(engine, `P${digits[30]}00`)).toThrow('This link was made by a newer version');
  });

  it('spells out a shipped rule set that has changed since', () => {
    const g = play({ ...PRESETS[1].engine, slide: 0 }, 'wufang', 2);
    expect(write(engine, g, 'en')).toContain('House rules (5x5 hand=13,12 ');
    expect(unpack(engine, pack(engine, g)).setup).toMatchObject({ ruleId: null, rule: g.setup.rule });
  });
});

/** The example in the document, which is therefore always right. */
const DOC = readFileSync(new URL('../docs/notation.md', import.meta.url), 'utf8');
const [CHINESE, ENGLISH] = [...DOC.matchAll(/^```text\n((?:丢方棋谱|Diufang game)\n[\s\S]*?)^```/gm)].map((m) => m[1]);
const [DRAWN, DRAWN_EN] = [...DOC.matchAll(/^```text\n((?:丢方残局|Diufang position)\n[\s\S]*?)^```/gm)].map((m) => m[1]);
const KEPT = 'P34k8JPWKgdqg7CVcdGQE2vIRzY2she';
const sample = () => read(engine, CHINESE);
/** The message about a text that cannot be read, in English. */
const trouble = (text: string) => {
  try {
    read(engine, text);
  } catch (e) {
    expect(e).toBeInstanceOf(NotationError);
    const { text: t, line } = e as NotationError;
    expect(t.zh).toMatch(/\p{Script=Han}/u);
    if (line) expect(t.zh).toContain(`第 ${line} 行`);
    return t.en;
  }
  return 'fine';
};

describe('two at one device', () => {
  const game = (seats: [Seat, Seat]): Game => ({ ...sample(), setup: { ...sample().setup, seats } });
  const [here, wang, li]: Seat[] = [{ kind: 'human' }, { kind: 'human', name: '王二' }, { kind: 'human', name: 'Li Si' }];
  const heads = (g: Game, lang: 'zh' | 'en') => write(engine, g, lang).split('\n').slice(3, 5);

  it('keep their names, on paper and in a link', () => {
    for (const seats of [[wang, li], [wang, here], [here, li], [here, here]] as [Seat, Seat][]) expectKept(game(seats));
    expect(heads(game([wang, li]), 'zh')).toEqual(['先手：王二', '后手：Li Si']);
    expect(heads(game([wang, here]), 'en')).toEqual(['First: 王二', 'Second: ?']);
    // As ever, two without a name go without a word.
    expect(heads(game([here, here]), 'zh')).toEqual([expect.stringMatching(/^日期/), expect.stringMatching(/^结果/)]);
  });

  it('look to older versions like two people from elsewhere, whose names those know', () => {
    const far = (s: Seat): Seat => ({ kind: 'remote', name: s.kind === 'human' ? (s.name ?? '') : '' });
    for (const seats of [[wang, li], [wang, here], [here, li]] as [Seat, Seat][]) {
      const [a, b] = [game(seats), game([far(seats[0]), far(seats[1])])];
      expect(pack(engine, a)).toBe(pack(engine, b));
      for (const lang of ['zh', 'en'] as const) expect(write(engine, a, lang)).toBe(write(engine, b, lang));
    }
  });

  it('may be called whatever they like', () => {
    const names = ['xb3', 'c3', '12. b2', 'd4-d7xc3', 'a: b', '王：二', 'ＡＢ１２', '（二）', '?!', '规矩', 'Result: draw', '第3手', '—', '😀👨\u200d👩\u200d👧', '一二三四五六七八九十一二三四五六', 'é̂', 'مرحبا', '3', '"', "O'Neil"];
    for (const name of names) {
      const one = person(name);
      expect(one, name).toEqual({ kind: 'human', name });
      for (const seats of [[one, li], [wang, one], [one, here]] as [Seat, Seat][]) expectKept(game(seats));
      // A friend elsewhere may be called the same.
      expectKept(game([{ kind: 'remote', name }, here]));
    }
  });

  it('are who they are if one of them is “me”', () => {
    for (const name of ['我', 'Me', '你']) {
      const g = game([{ kind: 'human', name }, wang]);
      const told = { setup: { seats: [here, { kind: 'remote', name: '王二' }] } };
      expect(read(engine, write(engine, g, 'zh'))).toMatchObject(told);
      expect(unpack(engine, pack(engine, g))).toMatchObject(told);
    }
  });
});

describe('a remark', () => {
  const said = (remark: string): Game => ({ ...sample(), remark });
  const line = (remark: string, lang: 'zh' | 'en') => write(engine, said(remark), lang).split('\n').find((l) => /^(备注|Note)/.test(l));
  /** What was written, and what comes back where it cannot be the same. */
  const ODD: [string, string?][] = [
    ['正月初二，在舅家下的'],
    ['New Year’s Day, at my uncle’s'],
    ['c3'],
    ['xb3'],
    ['Ｃ３ 丢得好'],
    ['12. b2'],
    ['3、那天下雨'],
    ['d4-d7xc3，把他看傻了'],
    ['晚上 8:30 下的'],
    ['结果：和棋'],
    ['备注：b2'],
    ['（笑）'],
    ['(笑) 真的（哭）'],
    ['（一（二）三）'],
    ['()'],
    ['c3 那一子丢得好（他自己也认了）', 'c3 那一子丢得好〔他自己也认了〕'],
    ['(c3) 也行 [d4]，｛妙｝', '〔c3〕 也行 〔d4〕，〔妙〕'],
    ['c3 后头半个（', 'c3 后头半个〔'],
    ['c3 ⑴ ⒜', 'c3 〔1〕 〔a〕'],
    ['* 好'],
    ['*c3*'],
    ['> 好'],
    ['# 1'],
    ['—'],
    ['b'],
    ['😀👨\u200d👩\u200d👧 e\u0302'.normalize('NFC')],
    ['مرحبا'],
    ['我'],
    ['字'.repeat(60)],
    [`c3${'字'.repeat(58)}`],
  ];

  it('stands below the result, in brackets if it speaks of points', () => {
    expect(line('正月初二，在舅家下的', 'zh')).toBe('备注：正月初二，在舅家下的');
    expect(line('正月初二，在舅家下的', 'en')).toBe('Note: 正月初二，在舅家下的');
    expect(line('c3 那一子丢得好（他自己也认了）', 'zh')).toBe('备注：（c3 那一子丢得好〔他自己也认了〕）');
    expect(line('c3 was the one', 'en')).toBe('Note: (c3 was the one)');
    expect(write(engine, said('好'), 'zh').split('\n').slice(6, 8)).toEqual(['结果：先手赢（对家子不够了）', '备注：好']);
  });

  it('comes back from the text, whatever it says', () => {
    for (const [remark, back = remark] of ODD) for (const lang of ['zh', 'en'] as const) expect(read(engine, write(engine, said(remark), lang)), remark).toEqual(said(back));
  });

  it('does not keep an older version from reading the game', () => {
    // To that one it is a line with a name that it does not know.
    for (const [remark] of ODD) for (const lang of ['zh', 'en'] as const) expect(read(engine, write(engine, said(remark), lang).replace(/^(备注|Note)(?=[:：])/m, 'Weather')), remark).toEqual(sample());
  });

  it('does not travel in a link', () => {
    for (const [remark] of ODD) expect(pack(engine, said(remark))).toBe(KEPT);
  });

  it('may be typed by hand, and is cut where it gets too long', () => {
    const remark = (text: string) => read(engine, `${text}\nb3 b2`).remark;
    for (const text of ['备注：好棋', '注: 好棋', 'Note：（好棋）', '**Remark:** 好棋', '> note: (好棋)', '备注：好棋\n备注：再说一句', '备注： \t好棋\u200b ']) expect(remark(text), text).toBe('好棋');
    for (const text of ['', '备注：', '备注：（）', '备注：（ ）', 'Notes: 好棋']) expect(remark(text), text).toBeUndefined();
    expect(remark(`备注：（${'c3，'.repeat(400)}）`)).toBe('c3，'.repeat(20));
    expect(remark(`备注：a${'\u202e长'.repeat(400)}`)).toBe(`a${' 长'.repeat(29)}`);
  });
});

describe('a game typed by hand', () => {
  it('looks the way docs/notation.md says', () => {
    expect(write(engine, sample(), 'zh')).toBe(CHINESE);
    expect(write(engine, sample(), 'en')).toBe(ENGLISH);
    expect(read(engine, ENGLISH)).toEqual(sample());
    expect(DOC).toContain(`#/review/${KEPT}`);
    expect(sample()).toMatchObject({
      setup: { ruleId: 'wufang', seats: [{ kind: 'human' }, { kind: 'ai', level: 3 }] },
      result: { winner: 0, how: 'few' },
      date: new Date(2026, 11, 24, 18, 40).getTime(),
    });
  });

  it('may be untidy', () => {
    const actions = sample().actions.slice(0, 12);
    const untidy = [
      'b3 b2 c3 c2 b4 c4 a4 a3 d4 c1 b1 e2',
      '1. b3 b2 2. c3 c2 3. b4 c4 4. a4 a3 5. d4 c1 6. b1 e2',
      '> Ｂ３，Ｂ２；Ｃ３、Ｃ２。\r\n> 第5手 B4！ 第6手 C4\r\n\r\n> A4 (稳当) a3 [?] D4 c1 b1 E2',
      '规矩：五方\n\n一盘好棋\n丢子：1、b3 2、b2\n3) c3 4) c2 5.b4 6.c4 7.a4 8.a3 9...d4 10...c1 11:b1 12:e2',
      'Rules: little five\nEvent: village fair\n**Result**: unfinished\nb3 b2 c3 c2 b4 c4 a4 a3 d4 c1 b1 e2',
    ];
    for (const text of untidy) expect(read(engine, text)).toMatchObject({ actions, result: { winner: 2, how: 'open' } });
    for (const text of untidy.slice(3)) expect(read(engine, text).setup.ruleId).toBe('wufang');
    // Before the typographic one, the game itself wrote a straight apostrophe.
    for (const name of ["Yan'an Square", 'yan’an']) expect(read(engine, `Rules: ${name}\nb3 b2`).setup.ruleId).toBe('yanan');
  });

  it('knows who won if the rules did not decide it', () => {
    const result = (s: string) => read(engine, `结果：${s}\nb3 b2`).result;
    expect(result('先手赢')).toEqual({ winner: 0, how: 'resign' });
    expect(result('后手赢（先手认输）')).toEqual({ winner: 1, how: 'resign' });
    expect(result('Second player won (first player ran out of time)')).toEqual({ winner: 1, how: 'time' });
    expect(result('先手赢（时间到了）')).toEqual({ winner: 0, how: 'time' });
    expect(result('先手赢（一步超时）')).toEqual({ winner: 0, how: 'slow' });
    expect(result('和棋')).toEqual({ winner: 2, how: 'agreed' });
    expect(result('')).toEqual({ winner: 2, how: 'open' });
    // Whatever is claimed, a game that is over by the rules is over.
    expect(read(engine, CHINESE.replace('先手赢（对家子不够了）', '后手赢'))).toEqual(sample());
  });

  it('may write captures and moves in several ways', () => {
    for (let seed = 2; seed < 20; seed += 2) {
      const g = play(PRESETS[1].engine, 'wufang', seed);
      const text = write(engine, g, 'zh');
      expect(text).toMatch(/ x[a-e]\d[\s\S]*[a-e]\d-[a-e]\d/);
      for (const [cross, dash] of [['×', '→'], [' x ', ' - '], ['掐', '—'], ['X', '－']])
        expect(read(engine, text.replace(/(?<=\d|^|\s)x(?=[a-h])/g, cross).replace(/(?<=[a-h]\d)-(?=[a-h])/g, dash)).actions).toEqual(g.actions);
    }
  });

  it('finds out by which rules it was played', () => {
    const found = PRESETS.map(({ id, engine: rule }) => {
      const g = play(rule, id, 4);
      const again = read(engine, write(engine, g, 'en').replace(/^Rules.*$/m, ''));
      expect(again).toMatchObject({ actions: g.actions, result: g.result });
      return again.setup.ruleId;
    });
    // Some sets are so close that a short game fits both.
    expect(found.filter((id, i) => id === PRESETS[i].id).length).toBeGreaterThan(7);
  });

  it('is told where it goes wrong', () => {
    const line = (n: number, text: string) => CHINESE.split('\n').map((l, i) => (i === n - 1 ? text : l)).join('\n');
    expect(trouble(line(12, '5. b4 6. c4 hello'))).toBe('Line 12: cannot read “hello”');
    expect(trouble(line(12, '5. b4 6. b2'))).toBe('Line 12, b2: there is a stone there already');
    expect(trouble(line(12, '5. b4 6. f9'))).toBe('Line 12: there is no f9 on this board');
    expect(trouble(line(12, '5. b4 6. c3-c4'))).toBe('Line 12, c3-c4: nothing can move before placing is over');
    expect(trouble(line(12, '5. b4 6. c4xb3'))).toBe('Line 12, xb3: nothing was completed, so nothing can be taken');
    expect(trouble(line(12, '5. b4-'))).toBe('Line 12: “b4-” is not complete');
    expect(trouble(line(12, '5. b4 6. c4x'))).toBe('Line 12: “x” is not complete');
    expect(trouble(line(19, '19. a5 20. d1'))).toBe('Line 19, d1: the stones taken have to come first, each with an x');
    expect(trouble(line(19, '19. a5xa4'))).toBe('Line 19, xa4: that stone belongs to the same player');
    expect(trouble(line(28, '28. b2-e3'))).toBe('Line 28, b2-e3: there is a stone on e3 already');
    expect(trouble(line(28, '28. b2'))).toBe('Line 28, b2: placing is over; a move needs two points, such as c3-c4');
    expect(trouble(`${CHINESE}46. b1-a1`)).toBe('Line 43, b1-a1: the game is already over here');
    expect(trouble(line(3, '规矩：十七方'))).toBe('Line 3: no rules here are called “十七方”');
    expect(trouble(line(3, '规矩：107x7'))).toBe('Line 3: no rules here are called “107x7”');
    expect(trouble(line(3, `规矩：5x5 ${'a'.repeat(1000)}`))).toBe('Line 3: this is too long to be a game');
    expect(trouble(line(3, '规矩：自家规矩 (16x9 hand=72,72)'))).toBe('Line 3: a board has 3 to 15 lines each way');
    expect(trouble(line(3, '规矩：自家规矩 (5x5 hand=13,12 speed=9)'))).toBe('Line 3: cannot make sense of speed=9 in the rules');
    expect(trouble('你吃了没')).toBe('There are no moves in this');
    expect(trouble('')).toBe('There are no moves in this');
    expect(trouble(`1. c3 ${'啊'.repeat(100)}`)).toBe(`Line 1: cannot read “${'啊'.repeat(20)}…”`);
  });

  it('does not keep anybody waiting, whatever was pasted', () => {
    const long = (s: string, room = LONGEST) => s.repeat(Math.ceil(room / s.length)).slice(0, room);
    const from = performance.now();
    for (const s of ['a', ' ', ':', ' :', '* ', '(', '( ', '(a1 ', '1', '1 ', '第 ', 'a1-', 'a1 b2 ', '1. a1 b2\n', 'P1a', '#/review/', 'hello ']) {
      // What stands above a game is read only if there is a move below it.
      const above = ['Rules: ', 'Rules: 5x5 = ', 'Rules: Little Five\nPosition: ', 'Note: ', 'Note: ('].map((t) => `${t}${long(s, LONGEST - 50)}\n1. a1`);
      for (const text of [long(s), `a1${long(s).slice(2)}`, `Rules: ${long(s).slice(7)}`, ...above]) {
        try {
          read(engine, text);
        } catch (e) {
          expect(e, s).toBeInstanceOf(NotationError);
        }
      }
      expect(findCode(long(s)) ?? '', s).toHaveLength(s === 'P1a' ? LONGEST : 0);
    }
    expect(performance.now() - from).toBeLessThan(15_000);
    expect(trouble(CHINESE + ' '.repeat(LONGEST))).toBe('This is too long to be a game');
  });
});

describe('a position with nothing played from it', () => {
  /** Drawn from the far side to the near one: a and b are stones of the two, x and y dead ones. */
  const from = (id: string, drawn: string, side: Side, hand: [number, number] = [0, 0]): Game => {
    const cells = [...drawn.replace(/\s/g, '')].map((c) => '.abxy'.indexOf(c));
    const { engine: rule } = PRESETS.find((p) => p.id === id)!;
    engine.setRule(rule);
    expect(engine.lay(cells, hand, side)).toBeNull();
    return { setup: { ruleId: id, rule, seats: [{ kind: 'human' }, { kind: 'human' }], clock: null }, start: [...engine.save()], actions: [], result: { winner: 2, how: 'open' }, date: 0 };
  };
  const over = from('wufang', 'bb.a. baa.. .aab. ...a. ....b', 1);
  const under = from('wufang', 'bb.a. baa.. .xab. ...a. ....b', 0, [7, 7]);

  it('comes back from its text and from its code', () => {
    for (const g of [over, under, from('ningxia', 'a......b '.repeat(7), 0)]) expectKept(g);
  });

  it('can be seen in the text by people who have no use for the code', () => {
    const lines = write(engine, over, 'zh').split('\n');
    expect(lines.slice(0, -2)).toEqual([
      '丢方残局', '', '规矩：五方（wufang）', '该谁：后手（走子）', '',
      '５●●＋○＋', '４●○○＋＋', '３＋○○●＋', '２＋＋＋○＋', '１＋＋＋＋●', '\u3000ａｂｃｄｅ', '',
      '○ 先手，盘上 6 子', '● 后手，盘上 5 子', '',
    ]);
    expect(lines.at(-2)).toMatch(/^摆法：[0-9A-Za-z]+$/);
    const english = write(engine, under, 'en');
    expect(english).toContain('To play: First (Placing)');
    expect(english).toContain('３＋＊ＯＸ＋');
    expect(english).toContain('Ｏ First, 5 on the board, 7 in hand');
    expect(english).toContain('＊ a dead stone');
  });

  it('looks the way docs/notation.md says', () => {
    const g = read(engine, DRAWN);
    expect([write(engine, g, 'zh'), write(engine, g, 'en')]).toEqual([DRAWN, DRAWN_EN]);
    expect(DOC).toContain(`#/review/${pack(engine, g)}`);
  });

  it('is found by its link, too', () => {
    const code = pack(engine, over);
    expect(findCode(`你走走看 https://example.org/diufang/#/position/${code}`)).toBe(code);
  });
});

describe('a link', () => {
  it('still opens what it was made for', () => {
    const { date, ...rest } = sample();
    // Links that people have kept must go on working: do not touch this one to make the test pass.
    expect(unpack(engine, KEPT)).toEqual({ ...rest, date: noon(date) });
    expect(pack(engine, sample())).toBe(KEPT);
    expect(replay(engine, unpack(engine, SAMPLE))).toHaveLength(66);
    expect(engine.view()).toMatchObject({ phase: Phase.Over, winner: 1, end: END_FEW });
  });

  it('breaks off what two engines have played for a night', () => {
    const rule: RuleSpec = { ...PRESETS.find((p) => p.id === 'wuhu')!.engine, quiet: 0, repeat: 0 };
    const roll = dice(3);
    engine.setRule(rule);
    engine.reset();
    const actions: number[] = [];
    while (actions.length < 5100) {
      const here = engine.save();
      const legal = engine.actions();
      for (let tries = 0; ; tries++) {
        engine.load(here);
        const a = legal[roll(legal.length)];
        engine.apply(a);
        const { phase, pending } = engine.view();
        // Nobody takes anything while there is something else to do, and so nobody wins.
        if (phase === Phase.Over || (pending && tries < 50)) continue;
        actions.push(a);
        break;
      }
    }
    const game: Game = { setup: { ruleId: null, rule, seats: [SEATS[0], SEATS[0]], clock: null }, actions, result: { winner: 1, how: 'resign' }, date: 0 };
    expect(unpack(engine, pack(engine, { ...game, actions: actions.slice(0, 5000) }))).toMatchObject({ actions: actions.slice(0, 5000), result: game.result });
    for (const n of [5001, 5100]) {
      const back = unpack(engine, pack(engine, { ...game, actions: actions.slice(0, n) }));
      expect(back.actions).toEqual(actions.slice(0, 5000));
      expect(back.result).toEqual({ winner: 2, how: 'open' });
    }
  });

  it('is found in whatever it was sent with', () => {
    expect(findCode(`看这盘 https://example.org/diufang/#/review/${KEPT} 你这一子不该动`)).toBe(KEPT);
    expect(findCode(`  ${KEPT}\n`)).toBe(KEPT);
    expect(findCode(CHINESE)).toBeNull();
  });

  it('says so when a part of it is missing', () => {
    for (let i = 1; i < KEPT.length; i++) {
      const other = KEPT[i] === '7' ? '8' : '7';
      expect(() => unpack(engine, KEPT.slice(0, i) + other + KEPT.slice(i + 1))).toThrow(NotationError);
      expect(() => unpack(engine, KEPT.slice(0, i))).toThrow(NotationError);
    }
  });

  it('is not believed if it is whole but makes no sense', () => {
    // A position to start from in which the game is over, and nobody has won it.
    expect(() => unpack(engine, 'PT4jvLVeYYXiI1')).toThrow(NotationError);
    // One that asks for a stone nobody has to give, and one of an exchange that nobody began.
    expect(() => unpack(engine, 'PGQCaSuUMdfLZ6BQXf6jZmfnsJsSv0pKcC8WgAw73y21eoJCrFQ8XDy9GnKo')).toThrow(NotationError);
    // An ending that only a later version knows: the next one after "slow". Its two check characters are found by trying.
    const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const setup = { ruleId: 'wufang', rule: PRESETS[1].engine, seats: [{ kind: 'human' }, { kind: 'human' }], clock: null } satisfies Game['setup'];
    const known = pack(engine, { setup, actions: [], result: { winner: 0, how: 'slow' }, date: 0 });
    let n = [...known.slice(1, -2)].reduce((sum, c) => sum * 62 + digits.indexOf(c), 0) + 32 * 8 * 8 * 2;
    let body = '';
    for (; n; n = Math.floor(n / 62)) body = digits[n % 62] + body;
    for (const a of digits) for (const b of digits) expect(() => unpack(engine, `P${body}${a}${b}`)).toThrow(NotationError);
  });
});

it('counts a move and the stones it takes as one turn', () => {
  for (let seed = 2; seed < 30; seed += 2) {
    const g = play(PRESETS[seed % PRESETS.length].engine, null, seed);
    const steps = replay(engine, g);
    const turns = turnsOf(steps);
    expect(turns.flatMap((t) => steps.slice(t.from, t.to))).toEqual(steps);
    turns.forEach((t, i) => i && turns[i - 1].phase === t.phase && t.phase === Phase.Press && expect(t.side).not.toBe(turns[i - 1].side));
  }
});

it('stays in the book if it began from where this version cannot begin', () => {
  const g: Game = { ...sample(), start: [1, 2, 3] };
  expect(replay(engine, g)).toEqual([]);
  expect(turnsOf(replay(engine, unpack(engine, pack(engine, g))))).toEqual([]);
  const r = new Review(g, engine, {} as Ai);
  expect([r.done.value, r.turns.length, r.chances.value]).toEqual([true, 0, [null]]);
});

describe('a review', () => {
  const rule = PRESETS[1].engine;
  /** Broken off, so that the end does not contradict what the stand-in thinks. */
  const game = (seed: number): Game => {
    const g = play(rule, 'wufang', seed * 2);
    return { ...g, actions: g.actions.slice(0, 30), result: { winner: 2, how: 'open' } };
  };

  /** Looks at a game with a stand-in for the engine: `mind` is what it thinks of the first player's chance after n actions. */
  function review(g: Game, mind: (n: number, second: boolean) => number, agrees = false) {
    const other = new Engine(new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url))));
    const looks: number[] = [];
    const ai = {
      setRule: async () => {},
      analyse: async ({ actions }: { actions: number[] }, { ms }: { ms: number }) => {
        replay(other, { ...g, actions });
        looks.push(actions.length);
        const second = ms >= 900;
        const p = mind(actions.length, second);
        const own = other.view().side ? 1 - p : p;
        const legal = other.actions();
        const played = g.actions[actions.length];
        const best = agrees && second ? played : (legal.find((a) => a !== played) ?? played);
        // The inverse of winChance.
        const moves = legal.map((action) => ({ action, score: Math.log(own / (1 - own)) * 256, depth: 1 }));
        return { moves, line: [best] };
      },
    } as unknown as Ai;
    return { r: new Review(g, engine, ai), looks };
  }
  /** An action well inside the placing, and the chance of the first player once it has gone wrong for whoever played it. */
  const BAD = 9;

  it('calls a clear loss a mistake, and names what would have been better', async () => {
    const g = game(1);
    const { r } = review(g, (n) => (n > BAD ? 0.8 : 0.5));
    await r.start();
    expect(r.done.value).toBe(true);
    expect(r.knots.value).toHaveLength(1);
    const [k] = r.knots.value;
    expect(k.at).toBe(BAD);
    expect(r.sideOf(BAD)).toBe(1);
    expect(k.before).toBeCloseTo(0.5);
    expect(k.after).toBeCloseTo(0.2);
    expect(r.better(k)).not.toEqual([g.actions[BAD]]);
    expect(r.fault(k)).toEqual({ t: 'placed' });
  });

  it('does not miss a square where one was made, but what more there was', () => {
    // The first player lacks one point for a square at the bottom, and one at the top for two at once.
    const [first, second] = [[0, 2, 5, 6, 7, 18, 19, 23], [10, 12, 14, 15, 17, 21, 3, 9]];
    const actions = first.flatMap((p, i) => [p, second[i]]);
    const fault = (played: number, best: number) => {
      const g: Game = { ...game(1), actions: [...actions, played] };
      return new Review(g, engine, {} as Ai).fault({ at: 16, line: [best], before: 0.9, after: 0.5 });
    };
    expect(fault(20, 24)).toEqual({ t: 'missed', square: true });
    expect(fault(24, 1)).toEqual({ t: 'missed', square: false });
  });

  it('lets no turn gain anything for whoever plays it, and calls small trembling nothing', async () => {
    const roll = dice(5);
    const { r } = review(game(2), () => 0.45 + roll(10) / 100);
    await r.start();
    expect(r.knots.value).toEqual([]);
    const c = r.chances.value as number[];
    expect(c).not.toContain(null);
    r.steps.forEach((s, i) => (s.side ? expect(c[i + 1]).toBeGreaterThanOrEqual(c[i]) : expect(c[i + 1]).toBeLessThanOrEqual(c[i])));
  });

  it('takes the blame back if a longer look prefers what was played', async () => {
    const { r } = review(game(3), (n, second) => (n > BAD && !second ? 0.8 : 0.5), true);
    await r.start();
    expect(r.knots.value).toEqual([]);
  });

  it('stops at once, and goes on from there the next time', async () => {
    const g = game(4);
    const first = review(g, (n) => {
      if (n === 6) first.r.stop();
      return 0.5;
    });
    await first.r.start();
    expect(first.r.done.value).toBe(false);
    expect(first.looks).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const then = review(g, () => 0.5);
    expect(then.r.chances.value.filter((c) => c !== null)).toHaveLength(7);
    await then.r.start();
    expect(then.r.done.value).toBe(true);
    expect(then.looks[0]).toBe(7);
    expect(review(g, () => 0.5).r.done.value).toBe(true);
  });

  it('goes on after the engine broke down', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let failures = 2;
    const { r, looks } = review(game(5), (n) => {
      if (n === 6 && failures-- > 0) throw new Error('Engine thread stopped');
      return 0.5;
    });
    await r.start();
    expect(r.done.value).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r.done.value).toBe(true);
    expect(looks.filter((n) => n === 6)).toHaveLength(3);
    expect(looks.filter((n) => n === 5)).toHaveLength(1);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
});
