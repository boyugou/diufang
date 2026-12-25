// The words the interface speaks. Terms follow src/content/glossary.ts.
import { apart, L, named, T, tr, type Text } from '../i18n';
import { aShape, capital, families, madeText, odd, safeText, shapeName } from '../content/say';
import type { Level } from '../engine/ai';
import { fromOf, kindOf, MOVE, Phase, TAKE, toOf, type Refusal, type Side, type View } from '../engine/engine';
import { presetById, type RuleSet, type RuleSpec, type RuleText } from '../engine/rules';
import type { Match, Tip } from '../game/match';
import { settings, type Result, type Seat, type Setup, type Speed } from '../game/store';
import type { Table } from '../game/table';
import type { PieceId, SceneId } from '../scene/types';

export const LEVELS: Record<Level, { name: Text; who: Text; about: Text }> = {
  1: { name: T('碎娃', 'Kid'), who: T('碎娃', 'the Kid'), about: T('刚学会成方，光看得见自己的子。', 'Has just learned to make squares, and sees only their own stones.') },
  2: { name: T('后生', 'Lad'), who: T('后生', 'the Lad'), about: T('手快心急，见子就掐，老忘了防。', 'Quick and eager. Takes whatever is there and forgets to defend.') },
  3: { name: T('庄稼汉', 'Farmer'), who: T('庄稼汉', 'the Farmer'), about: T('地头歇晌天天下，稳当，偶尔打盹。', 'Plays every noon at the edge of the field. Steady, but nods off now and then.') },
  4: { name: T('老把式', 'Old Hand'), who: T('老把式', 'the Old Hand'), about: T('下了一辈子，你走一步他看三步。', 'A lifetime of games. Sees three moves for every one of yours.') },
  5: { name: T('高方', 'Master'), who: T('高方', 'the Master'), about: T('十里八乡没几个人赢过他。', 'Few people in the surrounding villages have ever won against this one.') },
  6: { name: T('方王', 'King'), who: T('方王', 'the King'), about: T('自己跟自己下了上百万盘，想得深，算得远。', 'Has played over a million games against itself, and looks very far ahead.') },
};
export const levelOptions = [1, 2, 3, 4, 5, 6] as Level[];

export const SPEEDS: Record<Speed, Text> = {
  slow: { zh: '慢慢看', en: 'Slow' },
  normal: { zh: '平常', en: 'Normal' },
  fast: { zh: '快快下', en: 'Fast' },
};

export const SCENES: Record<SceneId, Text> = {
  loess: { zh: '树荫', en: 'Shade' },
  wheat: { zh: '麦场', en: 'Threshing floor' },
  slate: { zh: '石桌', en: 'Table' },
  brick: { zh: '砖院', en: 'Yard' },
  shore: { zh: '河滩', en: 'Riverbank' },
  rain: { zh: '檐下', en: 'Rain' },
  snow: { zh: '雪地', en: 'Snow' },
  kang: { zh: '炕桌', en: 'Kang' },
  lamp: { zh: '油灯', en: 'Lamp' },
  lantern: { zh: '灯笼', en: 'Lanterns' },
};

export const PIECES: Record<PieceId, [Text, Text]> = {
  stone: [T('石子', 'pebbles'), T('树枝', 'twigs')],
  pit: [T('杏核', 'apricot stones'), T('瓦片', 'tile shards')],
  reed: [T('羊粪蛋', 'droppings'), T('苇秆', 'reeds')],
  corn: [T('苞谷', 'corn kernels'), T('黑豆', 'black beans')],
  date: [T('红枣', 'red dates'), T('白果', 'ginkgo nuts')],
  cap: [T('红盖', 'red caps'), T('银盖', 'silver caps')],
  coin: [T('铜钱', 'coins'), T('瓷片', 'porcelain shards')],
  yunzi: [T('黑子', 'black'), T('白子', 'white')],
  jade: [T('玉璧', 'jade discs'), T('玉琮', 'jade blocks')],
};
/** The same as the two sides of a game, who play, win and lose. */
const SIDES: Record<PieceId, [Text, Text]> = {
  stone: [T('石子', 'the pebbles'), T('树枝', 'the twigs')],
  pit: [T('杏核', 'the apricot stones'), T('瓦片', 'the tile shards')],
  reed: [T('羊粪蛋', 'the droppings'), T('苇秆', 'the reeds')],
  corn: [T('苞谷', 'the corn kernels'), T('黑豆', 'the black beans')],
  date: [T('红枣', 'the red dates'), T('白果', 'the ginkgo nuts')],
  cap: [T('红盖', 'the red caps'), T('银盖', 'the silver caps')],
  coin: [T('铜钱', 'the coins'), T('瓷片', 'the porcelain shards')],
  yunzi: [T('黑子', 'the black stones'), T('白子', 'the white stones')],
  jade: [T('玉璧', 'the jade discs'), T('玉琮', 'the jade blocks')],
};
/** A side by its pieces, as a value. English says “pebbles have” and “black has”; elsewhere it is always several. */
export function sideOf(s: Side): Text {
  const { pieces } = settings.value;
  const other = { ...SIDES[pieces][s], is: 'pieces' };
  return { ...PIECES[pieces][s], is: pieces === 'yunzi' ? 'black or white' : 'pieces', other };
}

const DIGITS = '零一二三四五六七八九十';
const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** Small numbers as words, the way people say them. */
export const num = (n: number): Text => ({ zh: n === 2 ? '两' : n <= 10 ? DIGITS[n] : String(n), en: FEW[n] ?? String(n), n, other: () => String(n) });

/** What a shipped rule set is called, the line under it, or what it is like. */
export const presetText = (p: RuleSet, what: keyof RuleText) => tr({ zh: p.zh[what], en: p.en[what] });
export const ruleName = (id: string | null) => {
  const p = id && presetById(id);
  return p ? presetText(p, 'name') : L('自家规矩', 'House rules');
};
export const size = ({ cols, rows }: Pick<RuleSpec, 'cols' | 'rows'>) => apart(`${cols} × ${rows}`);

/** What somebody takes along to another device. */
export function luggage({ games, puzzles }: { games: number; puzzles: number }) {
  if (games && puzzles)
    return L('{games} 盘棋，{puzzles} 道残局', '{games, plural, one {# game} other {# games}}, {puzzles, plural, one {# puzzle} other {# puzzles}}', { games, puzzles });
  if (games) return L('{games} 盘棋', '{games, plural, one {# game} other {# games}}', { games });
  return puzzles ? L('{puzzles} 道残局', '{puzzles, plural, one {# puzzle} other {# puzzles}}', { puzzles }) : L('课、规矩和设置', 'Lessons, rules, settings');
}

/** A seat as it is shown: `somebody` is a person without a name, in a game that the player had no part in. */
export type Shown = Seat | { kind: 'somebody' };
type Seats = readonly [Shown, Shown];
/** What there is to know about a game when it is told. */
export type Told = Omit<Setup, 'seats'> & { seats: Seats };
export const twoHere = (seats: Seats) => seats.every((s) => s.kind === 'human');
/** Two people at one screen without names, or the same level against itself, go by their pieces. */
const alike = (seats: Seats) => twoHere(seats) || (seats[0].kind === 'ai' && seats[1].kind === 'ai' && seats[0].level === seats[1].level);
/** What somebody calls themselves. The same name twice tells nobody apart, and counts as none. */
function nameOf(seats: Seats, side: Side): string {
  const [seat, other] = [seats[side], seats[1 - side]];
  if (seat.kind === 'remote') return seat.name;
  return seat.kind === 'human' && other.kind === 'human' && seat.name !== other.name ? (seat.name ?? '') : '';
}

const YOU: Text = { ...T('你', 'you'), is: 'you' };
export const FRIEND = T('朋友', 'your friend');
const SOMEBODY = T('朋友', 'a friend');

/**
 * A seat in a sentence, as a value. What a verb has to agree with is one of `you`, `pieces`, which are several,
 * and anything else, which is one person. `{Who}` begins a sentence.
 */
export function called(seats: Seats, side: Side): Text {
  const seat = seats[side];
  const name = nameOf(seats, side);
  if (name) return named(name);
  if (alike(seats)) return sideOf(side);
  if (seat.kind === 'ai') return LEVELS[seat.level].who;
  if (seat.kind === 'remote') return FRIEND;
  return seat.kind === 'human' ? YOU : SOMEBODY;
}
/** What a seat is called where the name stands alone. */
export function seatName(seats: Seats, side: Side): string {
  const seat = seats[side];
  const name = nameOf(seats, side);
  if (name) return name;
  if (seat.kind === 'ai' && !alike(seats)) return tr(LEVELS[seat.level].name);
  return capital(tr(alike(seats) ? PIECES[settings.value.pieces][side] : called(seats, side)));
}
/** Both of them. */
export const versus = (seats: Seats) => L('{a}对{b}', '{a} v. {b}', { a: seatName(seats, 0), b: seatName(seats, 1) });
/** Whether anybody has a name of their own. */
export const isNamed = (seats: Seats) => !!nameOf(seats, 0) || !!nameOf(seats, 1);
/** The line under the name. */
export function seatNote(seats: Seats, side: Side) {
  const seat = seats[side];
  if (twoHere(seats)) return side ? L('后手', 'Second player') : L('先手', 'First player');
  return tr(alike(seats) && seat.kind === 'ai' ? LEVELS[seat.level].name : PIECES[settings.value.pieces][side]);
}
/** On a button that goes on with a game that broke off. Two levels of the engine can only be watched. */
export const goOn = (seats: Seats) => (seats.every((s) => s.kind === 'ai') ? L('接着看', 'Watch on') : L('接着下', 'Play on'));
/** Why a press led nowhere, and what would. */
export function refusal(why: Refusal, t: Table): Prompt {
  const v = t.view.value;
  const say = (big: string, small = ''): Prompt => ({ big, small, warn: true });
  switch (why) {
    case 'formed':
    case 'formedAlways':
      return say(L('这子掐不得', 'That stone is safe'), tr(safeText(t.rule)));
    case 'dead':
      return say(L('这子已经掐了', 'That one is taken already'), L('先留在盘上，等丢完了一起拿', 'It stays on the board until placing ends'));
    case 'occupied':
      return say(L('这搭有子了', 'There is a stone here already'));
    case 'centre':
      return say(L('头一子要丢在正当中', 'The first stone goes in the very centre'));
    case 'corner':
      return say(L('四个角不丢子', 'The corners are not used'));
    case 'blocked': {
      const note = t.note.value;
      if (note?.t === 'refused' && v.cells[note.p]) return say(L('这子走不动', 'That stone cannot move'), L('四面都堵着', 'It is shut in on every side'));
      return say(L('走不到', 'It cannot get there'), t.rule.slide ? L('只能顺着一条线走，不能拐弯，不能跳子', 'Along one line only: no turning, no jumping') : L('一次只走一格', 'One step at a time'));
    }
    case 'own':
      return say(L('这是你自己的子', 'That is your own stone'), L('要掐的是对家的子', 'Choose one of the other side'));
    case 'enemy':
      return v.yielding ? say(L('要让的是你自己的子', 'You have to give up one of your own')) : say(L('这是人家的子', 'That stone is not yours'), L('挑一个自己的子来走', 'Move one of your own'));
    case 'empty':
      return v.pending ? say(L('这搭没有子', 'There is no stone here')) : say(L('先挑一个自己的子', 'Pick one of your stones first'));
    default:
      return say(L('这会儿不行', 'Not now'));
  }
}

/** What the last stone put down or moved has achieved: 成了一方, 连方带溜. */
function made(t: Table): Text | null {
  const s = [...t.steps.value].reverse().find((x) => kindOf(x.action) !== TAKE);
  return s ? madeText(s.effect, t.rule) : null;
}

/** What happened in the last turn of either side and cannot be understood by looking at the board. */
function news(m: Match): string {
  const { rule, seats } = m.setup;
  const turns = m.table.steps.value.filter((s) => kindOf(s.action) !== TAKE).slice(-2).reverse();
  const last = turns[0];
  const caught = last?.effect.surrounded ?? [];
  if (caught.length && seats[1 - last.side].kind === 'human') {
    const who = called(seats, last.side);
    // While placing they may have to lie there until it is over, as those that are pinched do.
    if (m.table.view.value.cells[caught[0]] > 2) return L('{who}{made}', '{Made} for {who}', { who, made: madeText({ shapes: [], surrounded: caught }, rule)! });
    return L('{who}围死{n}子，提走了', '{Who} surrounded {n, plural, one {# stone} other {# stones}} and lifted {n, plural, one {it} other {them}}', { who, n: num(caught.length) });
  }
  // Shapes that found nothing to take.
  const idle = turns.find((s) => s.effect.gain && !s.view.pending && s.view.phase !== Phase.Over && (s.phase === Phase.Move || rule.placeMode < 3));
  const vain = idle && madeText(idle.effect, rule);
  if (vain) return L('{made}，可没有散子能掐，白成了', '{Made}, but there is no loose stone to take', { made: vain });
  const barred = turns.find((s) => s.effect.barred)?.effect.shapes.find((x) => x.barred);
  if (!barred) return '';
  const shape = { ...shapeName(barred, rule), other: aShape(barred, rule) };
  return rule.repeat === 2
    ? L('刚凑成{shape}的那一子，接着再凑成不算数', 'A stone that has just scored cannot score again at once', { shape })
    : L('刚凑成的{shape}，拆开又合上不算数', 'The same {shape}, closed again at once, earns nothing', { shape });
}

/** What a stone can complete under these rules: 方, 方或溜. */
const goals = (r: RuleSpec) => ({ shapes: families(r).map((f) => f.name) });
/** What to aim for while placing. */
const aim = (r: RuleSpec) => {
  if (!families(r).length || !r.placeMode) return '';
  if (r.placeMode === 3) return L('凑成{shapes, or}，先记着，丢满了一起掐', 'Each {shapes, or} is noted, and pays out when the board is full', goals(r));
  return families(r).length === 1 && r.square ? L('四子占住一格就成方', 'Four around a box is a square') : L('凑成{shapes, or}就能掐', 'Make a {shapes, or} to take', goals(r));
};

/** Why there is another exchange. The side that cannot move takes first, and then the other still owes a stone. */
function shutIn(m: Match) {
  const { side, owed } = m.table.view.value;
  const { seats } = m.setup;
  const blocked = (owed[1 - side] ? side : 1 - side) as Side;
  const who = !m.alone ? called(seats, blocked) : blocked === m.me ? YOU : T('对家', 'the other side');
  return L('{who}走不动了，两家再各掐一子', '{Who} cannot move, so each side takes one more', { who });
}

export interface Prompt {
  big: string;
  small: string;
  /** what the small line says when it is long: the bar has room for that at every turn, or the board would keep moving */
  room?: string;
  /** a word of warning rather than an instruction */
  warn?: boolean;
  /** A stone hangs over the board until one taps again, and these are the words that say so. */
  waits?: boolean;
}

/** What the engine recommends, and why, if that can be said. */
export function advice({ action, why }: Pick<Tip, 'action' | 'why'>, rule: RuleSpec): Pick<Prompt, 'big' | 'small'> {
  const kind = kindOf(action);
  const big = kind === TAKE ? L('掐这个', 'Take this one') : kind === MOVE ? L('这么走', 'Like this') : L('丢在这搭', 'Place it here');
  switch (why?.t) {
    case 'makes': {
      const made = madeText(why.effect, rule)!;
      return { big, small: why.takes ? L('{made}，能掐{n}子', '{Made}, and {n} to take', { made, n: num(why.takes) }) : L('{made}，先记着', '{Made}, to be paid out later', { made }) };
    }
    case 'blocks':
      return { big, small: kind === TAKE ? L('掐了它，他下一手就成不了', 'Without it they cannot score next turn') : L('他就差这一子，先给他堵上', 'They need this point to score, so be there first') };
    case 'sure':
      return { big, small: kind === TAKE ? L('掐了它，你下一手准能成', 'Without it you are sure to score next turn') : L('下一手准能成，他堵不住', 'You will score next turn, whatever they do') };
    case 'soon':
      return { big, small: kind === TAKE ? L('掐了它，你下一手就能成', 'Without it you can score next turn') : L('占住这搭，下一手就能成', 'From here you can score next turn') };
    default:
      return { big, small: '' };
  }
}

/** From this chance on a side has as good as won. */
export const SURE = 0.96;
/** Who stands better, given the chance of the first player. */
export function standing(seats: Seats, first: number): string {
  const side = first < 0.5 ? 1 : 0;
  const p = side ? 1 - first : first;
  const who = called(seats, side);
  if (p < 0.6) return L('两家差不多', 'Nothing in it');
  if (p < 0.78) return L('{who}稍好些', '{Who} {who, select, you {are} pieces {are} other {is}} a little ahead', { who });
  if (p < SURE) return L('{who}占了上风', '{Who} {who, select, you {are} pieces {are} other {is}} well ahead', { who });
  return L('{who}赢定了', '{Who} {who, select, you {have} pieces {have} other {has}} this won', { who });
}

/** Whose turn it is and for what, where nobody sits at the board yet. */
export function whose({ side, phase, pending, yielding }: View): string {
  const who = sideOf(side);
  if (yielding) return L('对家没路走了', 'The other side cannot move');
  if (pending) return L('{who}：掐对家{n}子', '{Who}: take {n, plural, one {# stone} other {# stones}}', { who, n: num(pending) });
  return phase === Phase.Place ? L('该{who}丢子', '{Who}: place a stone', { who }) : L('该{who}走子', '{Who} to move', { who });
}

/** The line at the heart of the interface: what is going on and what to do. */
export function promptFor(m: Match): Prompt {
  const usual = turnFor(m);
  const tip = m.advice;
  if (!tip || usual.warn || usual.waits) return usual;
  const { big, small } = advice(tip, m.setup.rule);
  return { ...usual, big, small: small || usual.small };
}

function turnFor(m: Match): Prompt {
  const t = m.table;
  const v = t.view.value;
  const { rule, seats } = m.setup;
  const seat = seats[v.side];
  const who = called(seats, v.side);
  const duo = twoHere(seats);
  const note = t.note.value;
  if (seat.kind === 'human' && note?.t === 'refused') return refusal(note.why, t);

  const own = v.yielding;
  const left = v.hand[0] + v.hand[1];
  const n = num(v.pending);
  const place = [aim(rule), L('还有 {n} 子', '{n} to go', { n: left })].filter(Boolean).join(' · ');
  const move = L('挪一子，凑成{shapes, or}就能掐', 'Move a stone. Make a {shapes, or} to take', goals(rule));
  const room = v.phase === Phase.Place ? place : v.phase === Phase.Move ? move : undefined;
  // In the exchange nothing is taken for the last stone, which may well have been the other side's.
  const scored = v.pending && !own && v.phase !== Phase.Press ? made(t) : null;
  // One side may have noted shapes while placing, and the other none.
  const tallied = rule.placeMode === 3 && t.steps.value.some((s) => s.side === v.side && s.phase === Phase.Place && s.effect.gain);
  // The last stone is still on its way.
  if (v.phase === Phase.Over) return { big: L('下完了', 'That was it'), small: '', room: move };
  if (seat.kind !== 'human') {
    const taking =
      seats[1 - v.side].kind === 'human'
        ? L('要掐你{n}子', 'Taking {n, plural, one {# stone} other {# stones}}', { n })
        : L('要掐{n}子', 'Taking {n, plural, one {# stone} other {# stones}}', { n });
    if (scored) return { big: L('{who}{made}', '{Made} for {who}', { who, made: scored }), small: taking, room };
    const exchange = v.again ? shutIn(m) : tallied ? taking : L('逼子', 'The exchange');
    return {
      big: seat.kind === 'remote' || alike(seats) ? L('该{who}了', '{Who} to play', { who }) : L('{who}在看棋', '{Who} is looking', { who }),
      small: news(m) || (v.phase === Phase.Place ? L('丢子 · 还有 {n} 子', 'Placing · {n, plural, one {# stone} other {# stones}} to go', { n: left }) : v.phase === Phase.Press ? exchange : L('走子', 'Moving')),
      room,
    };
  }
  // Where points are close together a tap has only aimed, and the stone waits for another one.
  if (t.aimed.value !== null) {
    if (v.pending) return { big: L('再点一下，就掐掉了', 'Tap once more to take it'), small: L('想换一个，就点别的', 'Or tap another one'), room, waits: true };
    return {
      big: v.phase === Phase.Place ? L('再点一下，就丢下了', 'Tap once more to place it') : L('再点一下，就走过去了', 'Tap once more to move it'),
      small: L('想换地方，就点别处', 'Or tap where you would rather have it'),
      room,
      waits: true,
    };
  }
  if (own) return { big: L('对家没路走了', 'The other side cannot move'), small: L('你得让出自己一子，给人家腾条路', 'Lift one of your own stones to let them out') };
  if (v.phase === Phase.Press) {
    return {
      big: duo ? L('{who}：掐对家{n}子', '{Who}: take {n, plural, one {# stone} other {# stones}}', { who, n }) : L('掐对家{n}子', 'Take {n, plural, one {# stone} other {# stones}}', { n }),
      small: v.again
        ? shutIn(m)
        : tallied
        ? L('丢子时记下的，这会儿一并掐', 'What was tallied while placing is paid out now')
        : L('子丢满了。拣挨着自己子的掐，才有路走', 'Board full. Take one beside your own stones, to make room'),
    };
  }
  if (v.pending) {
    // Of several, the first has been taken already.
    const more = kindOf(t.last.value?.action ?? 0) === TAKE && t.last.value?.side === v.side;
    return {
      big: more ? L('再掐{n}子', 'Take {n} more', { n }) : scored ? L('{made}，掐{n}子', '{Made}. Take {n}', { made: scored, n }) : L('掐{n}子', 'Take {n}', { n }),
      small: tr(safeText(t.bare ? { ...rule, protect: 2 } : rule)),
      room,
    };
  }
  if (v.phase === Phase.Place) {
    if (v.placed === 0 && rule.centerFirst && odd(rule))
      return { big: L('头一子，丢正当中', 'First stone, in the centre'), small: L('老规矩：先手占中', 'By custom the first player takes the middle') };
    return { big: duo ? L('该{who}丢子', '{Who}: place a stone', { who }) : L('该你丢子', 'Place a stone'), small: news(m) || place, room };
  }
  if (t.picked.value !== null) return { big: L('走到哪搭？', 'Where to?'), small: rule.slide ? L('顺着线走，几格都行，不能跳子', 'As far as you like along a line, without jumping') : L('顺着线走一格', 'One step along a line'), room };
  // While the last of them is still on its way, the end is not announced yet.
  const quiet = rule.quiet ? Math.max(1, rule.quiet - Math.floor(v.quiet / 2)) : 99;
  return {
    big: duo ? L('该{who}走子', '{Who} to move', { who }) : L('该你走子', 'Your move'),
    small: news(m) || (quiet > 8 ? move : countdown(m, quiet)),
    room,
  };
}

/** That nobody has taken anything for a while, and what comes of it. */
function countdown({ table, setup: { rule, seats } }: Match, n: number) {
  const { ahead } = table;
  // Surrounding a stone starts the count again just as pinching one does.
  const by = rule.surround ? 'both' : 'pinching';
  return ahead === null
    ? L('再走 {n} 步没人{by, select, both {吃} other {掐}}子，就和了', 'A draw in {n, plural, one {# move} other {# moves}} unless somebody takes', { n, by })
    : L('再走 {n} 步没人{by, select, both {吃} other {掐}}子，就算{who}赢', '{Who} {who, select, you {win} pieces {win} other {wins}} in {n, plural, one {# move} other {# moves}} unless somebody takes', { n, by, who: called(seats, ahead) });
}

/** Why a game ended. `who` lost it, or is nobody in a draw. */
export function endingText({ winner, how }: Result, { rule, seats, clock }: Told): string {
  const who = called(seats, winner === 1 ? 0 : 1);
  const n = num(rule.loseBelow);
  switch (how) {
    case 'few':
      if (rule.loseBelow < 2) return L('{who}一个子也不剩', '{Who} {who, select, you {have} pieces {have} other {has}} no stones left', { who });
      return rule.loseBelow === 4 && rule.square
        ? L('{who}剩下不到{n}个子，再也成不了方', '{Who} {who, select, you {have} pieces {have} other {has}} fewer than {n} stones left', { who, n })
        : L('{who}剩下不到{n}个子', '{Who} {who, select, you {have} pieces {have} other {has}} fewer than {n} stones left', { who, n });
    case 'stuck':
      return L('{who}一步也走不动，撑死了', '{Who} {who, select, you {have} pieces {have} other {has}} not a single move left', { who });
    case 'quiet':
      if (!rule.quietResult) return L('谁也掐不动谁', 'Nobody could take any more');
      if (rule.quietResult === 1) return winner === 2 ? L('谁也掐不动谁，数下来一样多', 'Nobody could take any more, and the stones are equal') : L('谁也掐不动谁，数子定输赢', 'Nobody could take any more, so the stones were counted');
      return winner === 2 ? L('谁也掐不动谁，掐得一样多', 'Nobody could take any more, and both have taken the same') : L('谁也掐不动谁，掐得多的赢', 'Nobody could take any more, so the side that took more stones won');
    case 'resign':
      return L('{who}认输了', '{Who} resigned', { who });
    case 'time':
      if (winner === 2) return L('时间到了，两家子一样多', 'Time was up, and the stones are equal');
      return clock?.byStones ? L('时间到了，数子定输赢', 'Time was up, so the stones were counted') : L('{who}的时间用完了', '{Who} ran out of time', { who });
    case 'slow':
      return L('{who}这一步超时了', '{Who} took too long over one move', { who });
    case 'agreed':
      return L('两家说好和了', 'Agreed');
    case 'open':
      return L('没下完', 'Not finished');
  }
}

/** Points are named like a map: columns by letter, rows by number from the near side. */
export const pointName = (p: number, r: RuleSpec) => `${String.fromCharCode(97 + (p % r.cols))}${r.rows - Math.floor(p / r.cols)}`;

/** One turn in the notation of the records: d4, d4-d7, with x for stones taken. */
export function notate(actions: number[], r: RuleSpec): string {
  return actions
    .map((a) => (kindOf(a) === TAKE ? `x${pointName(toOf(a), r)}` : kindOf(a) === MOVE ? `${pointName(fromOf(a), r)}-${pointName(toOf(a), r)}` : pointName(toOf(a), r)))
    .join('');
}

export function outcome(r: { result: Result; setup: Told }): string {
  const { winner, how } = r.result;
  if (how === 'open') return L('没下完', 'Not finished');
  if (winner === 2) return L('和了', 'Drawn');
  const seats = r.setup.seats;
  const human = seats.filter((s) => s.kind === 'human').length;
  if (human === 1) return seats[winner].kind === 'human' ? L('你赢了', 'You won') : L('你输了', 'You lost');
  return L('{who}赢了', '{Who} won', { who: called(seats, winner) });
}
