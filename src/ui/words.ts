// The words the interface speaks. Terms follow src/content/glossary.ts.
import type { Text } from '../i18n';
import { L, lang, tr } from '../i18n';
import { capital, families, list, madeText, odd, safeText, shapeName } from '../content/say';
import type { Level } from '../engine/ai';
import { kindOf, MOVE, Phase, TAKE, toOf, type Refusal, type Side } from '../engine/engine';
import { presetById, type RuleSpec } from '../engine/rules';
import type { Match, Tip } from '../game/match';
import { settings, type GameRecord, type Result, type Seat, type Setup, type Speed } from '../game/store';
import type { Table } from '../game/table';
import type { PieceId, SceneId } from '../scene/types';

export const LEVELS: Record<Level, { name: Text; about: Text }> = {
  1: { name: { zh: '碎娃', en: 'Kid' }, about: { zh: '刚学会成方，光看得见自己的子。', en: 'Has just learned to make squares, and sees only their own stones.' } },
  2: { name: { zh: '后生', en: 'Lad' }, about: { zh: '手快心急，见子就掐，老忘了防。', en: 'Quick and eager. Takes whatever is there and forgets to defend.' } },
  3: { name: { zh: '庄稼汉', en: 'Farmer' }, about: { zh: '地头歇晌天天下，稳当，偶尔打盹。', en: 'Plays every noon at the edge of the field. Steady, but nods off now and then.' } },
  4: { name: { zh: '老把式', en: 'Old Hand' }, about: { zh: '下了一辈子，你走一步他看三步。', en: 'A lifetime of games. Sees three moves for every one of yours.' } },
  5: { name: { zh: '高方', en: 'Master' }, about: { zh: '十里八乡没几个人赢过他。', en: 'Few people in the surrounding villages have ever won against this one.' } },
  6: { name: { zh: '方王', en: 'King' }, about: { zh: '自己跟自己下了上百万盘，想得深，算得远。', en: 'Has played over a million games against itself, and looks very far ahead.' } },
};
export const levelOptions = [1, 2, 3, 4, 5, 6] as Level[];

export const SPEEDS: Record<Speed, Text> = {
  slow: { zh: '慢慢看', en: 'Slow' },
  normal: { zh: '平常', en: 'Normal' },
  fast: { zh: '快快下', en: 'Fast' },
};

export const SCENES: Record<SceneId, Text> = {
  loess: { zh: '树荫', en: 'Shade' },
  snow: { zh: '雪地', en: 'Snow' },
  lamp: { zh: '油灯', en: 'Lamp' },
  slate: { zh: '石桌', en: 'Table' },
  brick: { zh: '砖院', en: 'Yard' },
};

export const PIECES: Record<PieceId, [Text, Text]> = {
  stone: [{ zh: '石子', en: 'pebbles' }, { zh: '树枝', en: 'twigs' }],
  pit: [{ zh: '杏核', en: 'apricot stones' }, { zh: '瓦片', en: 'tile shards' }],
  date: [{ zh: '红枣', en: 'red dates' }, { zh: '白果', en: 'ginkgo nuts' }],
  yunzi: [{ zh: '黑子', en: 'black' }, { zh: '白子', en: 'white' }],
};

const DIGITS = '零一二三四五六七八九十';
/** Small numbers as words, the way people say them. */
export const num = (n: number) => {
  if (lang.value === 'en') return ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? String(n);
  return n === 2 ? '两' : n <= 10 ? DIGITS[n] : String(n);
};
const stones = (n: number) => `${num(n)} ${n === 1 ? 'stone' : 'stones'}`;

export const ruleName = (id: string | null) => {
  const p = id && presetById(id);
  return p ? tr({ zh: p.zh.name, en: p.en.name }) : L('自家规矩', 'House rules');
};
export const size = (r: RuleSpec) => `${r.cols} × ${r.rows}`;

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What somebody takes along to another device. */
export function luggage({ games, puzzles }: { games: number; puzzles: number }) {
  if (games && puzzles) return L(`${games} 盘棋，${puzzles} 道残局`, `${many(games, 'game')}, ${many(puzzles, 'puzzle')}`);
  if (games) return L(`${games} 盘棋`, many(games, 'game'));
  return puzzles ? L(`${puzzles} 道残局`, many(puzzles, 'puzzle')) : L('课、规矩和设置', 'Lessons, rules, settings');
}

type Seats = readonly [Seat, Seat];
const twoHere = (seats: Seats) => seats.every((s) => s.kind === 'human');
/** Two people at one screen, or the same level against itself, go by their pieces. */
const alike = (seats: Seats) => twoHere(seats) || (seats[0].kind === 'ai' && seats[1].kind === 'ai' && seats[0].level === seats[1].level);

/** What a seat is called. */
export function seatName(seats: Seats, side: Side): string {
  const seat = seats[side];
  if (alike(seats)) return capital(tr(PIECES[settings.value.pieces][side]));
  if (seat.kind === 'ai') return tr(LEVELS[seat.level].name);
  if (seat.kind === 'remote') return seat.name || L('朋友', 'Your friend');
  return L('你', 'You');
}
/** The same inside a sentence, which in English needs an article for the levels. */
export const called = (seats: Seats, side: Side) => (seats[side].kind === 'ai' && !alike(seats) ? L('', 'The ') : '') + seatName(seats, side);
/** The line under the name. */
export function seatNote(seats: Seats, side: Side) {
  const seat = seats[side];
  if (twoHere(seats)) return side ? L('后手', 'Second player') : L('先手', 'First player');
  return tr(alike(seats) && seat.kind === 'ai' ? LEVELS[seat.level].name : PIECES[settings.value.pieces][side]);
}
/** On a button that goes on with a game that broke off. Two levels of the engine can only be watched. */
export const goOn = (seats: Seats) => (seats.every((s) => s.kind === 'ai') ? L('接着看', 'Watch on') : L('接着下', 'Play on'));
/** "has" or "have" after a seat's name. */
export const has = (seats: Seats, side: Side) => (alike(seats) ? (settings.value.pieces === 'yunzi' ? 'has' : 'have') : seats[side].kind === 'human' ? 'have' : 'has');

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
function made(t: Table): string {
  const s = [...t.steps.value].reverse().find((x) => kindOf(x.action) !== TAKE);
  const text = s && madeText(s.effect, t.rule);
  return text ? tr(text) : '';
}

/** What happened in the last turn of either side and cannot be understood by looking at the board. */
function news(m: Match): string {
  const { rule, seats } = m.setup;
  const turns = m.table.steps.value.filter((s) => kindOf(s.action) !== TAKE).slice(-2).reverse();
  const last = turns[0];
  if (last?.effect.surrounded.length && seats[1 - last.side].kind === 'human') {
    const n = last.effect.surrounded.length;
    return L(`${seatName(seats, last.side)}围死${num(n)}子，提走了`, `${called(seats, last.side)} surrounded ${stones(n)} and lifted ${n === 1 ? 'it' : 'them'}`);
  }
  // Shapes that found nothing to take.
  const idle = turns.find((s) => s.effect.gain && !s.view.pending && s.view.phase !== Phase.Over && (s.phase === Phase.Move || rule.placeMode < 3));
  const vain = idle && madeText(idle.effect, rule);
  if (vain) return L(`${vain.zh}，可没有散子能掐，白成了`, `${vain.en}, but there is no loose stone to take`);
  const shape = turns.find((s) => s.effect.barred)?.effect.shapes.find((x) => x.barred);
  if (!shape) return '';
  const name = shapeName(shape, rule);
  return rule.repeat === 2
    ? L(`刚凑成${name.zh}的那一子，接着再凑成不算数`, `A stone that has just scored cannot score again at once`)
    : L(`刚凑成的${name.zh}，拆开又合上不算数`, `The same ${name.en}, closed again at once, earns nothing`);
}

/** What a stone can complete under these rules, inside a sentence: 方, 方或溜. */
const goals = (r: RuleSpec) => {
  const f = families(r);
  return L([f.slice(0, -1).map((x) => x.zh).join('、'), f[f.length - 1]?.zh].filter(Boolean).join('或'), list(f.map((x) => x.en), 'or'));
};
/** What to aim for while placing. */
const aim = (r: RuleSpec) => {
  if (!families(r).length || !r.placeMode) return '';
  if (r.placeMode === 3) return L(`凑成${goals(r)}，先记着，丢满了一起掐`, `Each ${goals(r)} is noted, and pays out when the board is full`);
  return families(r).length === 1 && r.square ? L('四子占住一格就成方', 'Four around a box is a square') : L(`凑成${goals(r)}就能掐`, `Make a ${goals(r)} to take`);
};

/** Why there is another exchange. The side that cannot move takes first, and then the other still owes a stone. */
function shutIn(m: Match) {
  const { side, owed } = m.table.view.value;
  const { seats } = m.setup;
  const blocked = (owed[1 - side] ? side : 1 - side) as Side;
  const who = !m.alone ? seatName(seats, blocked) : blocked === m.me ? L('你', 'You') : L('对家', 'The other side');
  return L(`${who}走不动了，两家再各掐一子`, `${who} cannot move, so each side takes one more`);
}

export interface Prompt {
  big: string;
  small: string;
  /** what the small line says when it is long: the bar has room for that at every turn, or the board would keep moving */
  room?: string;
  /** a word of warning rather than an instruction */
  warn?: boolean;
}

/** What the engine recommends, and why, if that can be said. */
function advice({ action, why }: Tip, rule: RuleSpec): Pick<Prompt, 'big' | 'small'> {
  const kind = kindOf(action);
  const big = kind === TAKE ? L('掐这个', 'Take this one') : kind === MOVE ? L('这么走', 'Like this') : L('丢在这搭', 'Place it here');
  switch (why?.t) {
    case 'makes': {
      const { zh, en } = madeText(why.effect, rule)!;
      return { big, small: why.takes ? L(`${zh}，能掐${num(why.takes)}子`, `${en}, and ${num(why.takes)} to take`) : L(`${zh}，先记着`, `${en}, to be paid out later`) };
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

/** The line at the heart of the interface: what is going on and what to do. */
export function promptFor(m: Match): Prompt {
  const usual = turnFor(m);
  const tip = m.advice;
  if (!tip || usual.warn) return usual;
  const { big, small } = advice(tip, m.setup.rule);
  return { ...usual, big, small: small || usual.small };
}

function turnFor(m: Match): Prompt {
  const t = m.table;
  const v = t.view.value;
  const { rule, seats } = m.setup;
  const seat = seats[v.side];
  const name = seatName(seats, v.side);
  const duo = twoHere(seats);
  const note = t.note.value;
  if (seat.kind === 'human' && note?.t === 'refused') return refusal(note.why, t);

  const own = v.yielding;
  const left = v.hand[0] + v.hand[1];
  const toGo = L(`还有 ${left} 子`, `${left} to go`);
  const place = [aim(rule), toGo].filter(Boolean).join(' · ');
  const move = L(`挪一子，凑成${goals(rule)}就能掐`, `Move a stone. Make a ${goals(rule)} to take`);
  const room = v.phase === Phase.Place ? place : v.phase === Phase.Move ? move : undefined;
  // The last stone is still on its way.
  if (v.phase === Phase.Over) return { big: L('下完了', 'That was it'), small: '', room: move };
  if (seat.kind !== 'human') {
    if (v.pending && !own && made(t))
      return { big: L(`${name}${made(t)}`, `${made(t)} for ${called(seats, v.side).replace(/^The/, 'the')}`), small: L(`要掐${seats[1 - v.side].kind === 'human' ? '你' : ''}${num(v.pending)}子`, `Taking ${stones(v.pending)}`), room };
    return {
      big: seat.kind === 'remote' || alike(seats) ? L(`该${name}了`, `${name} to play`) : L(`${name}在看棋`, `${called(seats, v.side)} is looking`),
      small: news(m) || (v.phase === Phase.Place ? L(`丢子 · 还有 ${left} 子`, `Placing · ${left} ${left === 1 ? 'stone' : 'stones'} to go`) : v.phase === Phase.Press ? v.again ? shutIn(m) : L('逼子', 'The exchange') : L('走子', 'Moving')),
      room,
    };
  }
  if (own) return { big: L('对家没路走了', 'The other side cannot move'), small: L('你得让出自己一子，给人家腾条路', 'Lift one of your own stones to let them out') };
  if (v.phase === Phase.Press) {
    return {
      big: L(`${duo ? name + '：' : ''}掐对家${num(v.pending)}子`, `Take ${stones(v.pending)}`),
      small: v.again
        ? shutIn(m)
        : t.steps.value.some((s) => s.phase === Phase.Place && s.effect.gain) && rule.placeMode === 3
        ? L('丢子时记下的，这会儿一并掐', 'What was tallied while placing is paid out now')
        : L('子丢满了。拣挨着自己子的掐，才有路走', 'Board full. Take one beside your own stones, to make room'),
    };
  }
  if (v.pending) {
    // Of several, the first has been taken already.
    const more = kindOf(t.last.value?.action ?? 0) === TAKE && t.last.value?.side === v.side;
    return {
      big: more ? L(`再掐${num(v.pending)}子`, `Take ${num(v.pending)} more`) : L(`${made(t) && made(t) + '，'}掐${num(v.pending)}子`, `${made(t) && made(t) + '. '}Take ${num(v.pending)}`),
      small: tr(safeText(rule)),
      room,
    };
  }
  if (v.phase === Phase.Place) {
    if (v.placed === 0 && rule.centerFirst && odd(rule))
      return { big: L('头一子，丢正当中', 'First stone, in the centre'), small: L('老规矩：先手占中', 'By custom the first player takes the middle') };
    return { big: L(`该${duo ? name : '你'}丢子`, duo ? `${name}: place a stone` : 'Place a stone'), small: news(m) || place, room };
  }
  if (t.picked.value !== null) return { big: L('走到哪搭？', 'Where to?'), small: rule.slide ? L('顺着线走，几格都行，不能跳子', 'As far as you like along a line, without jumping') : L('顺着线走一格', 'One step along a line'), room };
  // While the last of them is still on its way, the end is not announced yet.
  const quiet = rule.quiet ? Math.max(1, rule.quiet - Math.floor(v.quiet / 2)) : 99;
  const moves = `${quiet} ${quiet === 1 ? 'move' : 'moves'}`;
  // Surrounding a stone starts the count again just as pinching one does.
  const eat = rule.surround ? '吃' : '掐';
  const { ahead } = t;
  const end = ahead === null ? L('就和了', 'A draw') : L(`就算${seatName(seats, ahead)}赢`, `${called(seats, ahead)} ${has(seats, ahead) === 'has' ? 'wins' : 'win'}`);
  return {
    big: L(`该${duo ? name : '你'}走子`, duo ? `${name} to move` : 'Your move'),
    small: news(m) || (quiet > 8 ? move : L(`再走 ${quiet} 步没人${eat}子，${end}`, `${end} in ${moves} unless somebody takes`)),
    room,
  };
}

/** Why a game ended. `who` lost it, or is nobody in a draw. */
export function endingText({ winner, how }: Result, { rule, seats, clock }: Setup): string {
  const side = winner === 1 ? 0 : 1;
  const who = called(seats, side);
  const have = has(seats, side);
  switch (how) {
    case 'few':
      if (rule.loseBelow < 2) return L(`${who}一个子也不剩`, `${who} ${have} no stones left`);
      return L(`${who}剩下不到${num(rule.loseBelow)}个子${rule.loseBelow === 4 && rule.square ? '，再也成不了方' : ''}`, `${who} ${have} fewer than ${num(rule.loseBelow)} stones left`);
    case 'stuck':
      return L(`${who}一步也走不动，撑死了`, `${who} ${have} not a single move left`);
    case 'quiet':
      if (!rule.quietResult) return L('谁也掐不动谁', 'Nobody could take any more');
      if (rule.quietResult === 1) return winner === 2 ? L('谁也掐不动谁，数下来一样多', 'Nobody could take any more, and the stones are equal') : L('谁也掐不动谁，数子定输赢', 'Nobody could take any more, so the stones were counted');
      return winner === 2 ? L('谁也掐不动谁，掐得一样多', 'Nobody could take any more, and both have taken the same') : L('谁也掐不动谁，掐得多的赢', 'Nobody could take any more, so the side that took more stones won');
    case 'resign':
      return L(`${who}认输了`, `${who} resigned`);
    case 'time':
      if (winner === 2) return L('时间到了，两家子一样多', 'Time was up, and the stones are equal');
      return clock?.byStones ? L('时间到了，数子定输赢', 'Time was up, so the stones were counted') : L(`${who}的时间用完了`, `${who} ran out of time`);
    case 'slow':
      return L(`${who}这一步超时了`, `${who} took too long over one move`);
    case 'agreed':
      return L('两家说好和了', 'Agreed');
    case 'open':
      return L('没下完', 'Not finished');
  }
}

/** Points are named like a map: columns by letter, rows by number from the near side. */
export const pointName = (p: number, r: RuleSpec) => `${'abcdefgh'[p % r.cols]}${r.rows - Math.floor(p / r.cols)}`;

/** One turn in the notation of the records: d4, d4-d7, with x for stones taken. */
export function notate(actions: number[], r: RuleSpec): string {
  return actions
    .map((a) => (kindOf(a) === TAKE ? `x${pointName(toOf(a), r)}` : kindOf(a) === MOVE ? `${pointName((a >> 7) & 127, r)}-${pointName(toOf(a), r)}` : pointName(toOf(a), r)))
    .join('');
}

export function outcome(r: Pick<GameRecord, 'result' | 'setup'>): string {
  const { winner, how } = r.result;
  if (how === 'open') return L('没下完', 'Not finished');
  if (winner === 2) return L('和了', 'Drawn');
  const seats = r.setup.seats;
  const human = seats.filter((s) => s.kind === 'human').length;
  if (human === 1) return seats[winner].kind === 'human' ? L('你赢了', 'You won') : L('你输了', 'You lost');
  return L(`${seatName(seats, winner)}赢了`, `${called(seats, winner)} won`);
}
