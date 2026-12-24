import { fillHands, netFor, presetById, type RuleSpec } from '../engine/rules';
import { same, T as t, type Text } from '../i18n';
import { describeRule, type Section, type ShapeExample } from './rules';

/** The chapters of the editor. All but the first are chapters of the written rules too. */
export type Part = 'board' | Exclude<Section['id'], 'goal'>;

/** One thing about a rule set that can be changed, with the choices that make sense right now. */
export interface Field {
  id: string;
  part: Part;
  kind: 'size' | 'pick' | 'switch' | 'count';
  label: Text;
  hint?: Text;
  value: number;
  values: number[];
  /** a value in words */
  text(v: number): Text;
  /** what a value means, where its name alone does not say */
  note?(v: number): Text;
  /** for a shape: what it looks like, whether it counts at the moment or not */
  shape?: ShapeExample;
  /** the wishes with this one changed */
  set(v: number): RuleSpec;
}

/** lines each way */
export const LEAST = 4;
export const MOST = 15;
/** what a line or a diagonal may take at most */
const TAKES = 8;
/** and below how many stones a game may be lost */
const LOST = 8;
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const clamp = (n: number, from: number, to: number) => Math.max(from, Math.min(to, n));

const odd = (r: RuleSpec) => r.cols % 2 === 1 && r.rows % 2 === 1;
const total = (r: RuleSpec) => r.hand[0] + r.hand[1];
/** Points that stones can be placed on. */
const open = (r: RuleSpec) => r.cols * r.rows - (r.noCorners ? 4 : 0);
const filled = (r: RuleSpec) => total(r) >= open(r);
/** Once placing is over, nothing could move unless somebody had been pinched. */
const crowded = (r: RuleSpec) => filled(r) && !r.noCorners;
const longest = (r: RuleSpec) => Math.min(r.cols, r.rows);
/** Stones are pinched between placing and moving, at least in some games. */
const exchanges = (r: RuleSpec) => r.press > 0 || r.placeMode === 3;

/**
 * Turns what somebody wished for into rules that can be played: whatever has no meaning in this
 * combination is switched off, and every number is brought within reach. The wishes themselves are
 * kept elsewhere, so that a palace comes back when the board has a centre again.
 */
export function tidy(wish: RuleSpec): RuleSpec {
  const cols = clamp(wish.cols, LEAST, MOST);
  const rows = clamp(wish.rows, LEAST, MOST);
  let r: RuleSpec = { ...wish, cols, rows, hand: [...wish.hand] };
  if (filled(r)) r = fillHands(r);
  const least = clamp(Math.min(...r.hand), LEAST + 1, Math.floor(open(r) / 2));
  if (!filled(r)) r.hand = [least, least];
  if (!odd(r)) Object.assign(r, { centerFirst: 0, palace: 0, tigerBig: 0, tigerSmall: 0 });
  // The game is named after the square, so that always counts.
  r.square = Math.max(1, r.square);
  r.diag = r.diag.map((gain, i) => (i + 3 <= longest(r) ? gain : 0));
  r.loseBelow = clamp(r.loseBelow, 1, Math.min(LOST, Math.min(...r.hand) - 1));
  if (crowded(r)) r.press = Math.max(1, r.press);
  if (r.placeMode === 0 || r.placeMode === 3) r.press = Math.min(1, r.press);
  if (r.placeMode !== 3) r.pressBonus = 0;
  if (!exchanges(r)) {
    if (r.moveFirst === 2) r.moveFirst = Math.min(1, r.pressFirst);
    r.pressFirst = 1;
  }
  if (!r.quiet) r.quietResult = 0;
  return r;
}

/** A change of the board. Hands that filled the old one fill the new one as well. */
function reshape(wish: RuleSpec, change: Partial<RuleSpec>): RuleSpec {
  const was = tidy(wish);
  const next = { ...wish, ...change };
  if (was.diag.some((gain) => gain > 0)) {
    next.diag = next.diag.map((gain) => gain);
    // Longer ones than those in the list never count.
    for (let i = longest(was) - 2; i <= longest(next) - 3 && i < next.diag.length; i++) next.diag[i] ||= Math.min(TAKES, next.diag[i - 1] + 1);
  }
  return filled(was) ? fillHands(next) : next;
}

const PAIR = 1000;
/** Two numbers as one: a board as the value of the field `size`, the stones of both sides as that of `hand`. And back. */
export const paired = (a: number, b: number) => a * PAIR + b;
export const parted = (v: number): [a: number, b: number] => [Math.floor(v / PAIR), v % PAIR];

/** Everything about these wishes that can be changed, in the order of the written rules. */
export function fieldsOf(wish: RuleSpec): Field[] {
  const r = tidy(wish);
  const out: Field[] = [];
  const put = (change: Partial<RuleSpec>): RuleSpec => ({ ...wish, ...change });
  type Simple = { [K in keyof RuleSpec]: RuleSpec[K] extends number ? K : never }[keyof RuleSpec];

  const choose = (part: Part, id: Simple, label: Text, options: [value: number, text: Text, note?: Text][]) => {
    const find = (v: number) => options.find((o) => o[0] === v)!;
    out.push({
      id,
      part,
      kind: 'pick',
      label,
      value: r[id],
      values: options.map((o) => o[0]),
      text: (v) => find(v)[1],
      note: options[0][2] && ((v) => find(v)[2]!),
      set: (v) => put({ [id]: v }),
    });
  };
  const toggle = (part: Part, id: Simple, label: Text, hint?: Text, set = (v: number) => put({ [id]: v })) =>
    out.push({ id, part, kind: 'switch', label, hint, value: r[id], values: [0, 1], text: (v) => (v ? t('要', 'yes') : t('不要', 'no')), set });

  // ---- the board ----

  out.push({
    id: 'size',
    part: 'board',
    kind: 'size',
    label: t('横竖几道线', 'Lines'),
    value: paired(r.cols, r.rows),
    values: range(LEAST, MOST).flatMap((rows) => range(LEAST, MOST).map((cols) => paired(cols, rows))),
    text: (v) => {
      const [cols, rows] = parted(v);
      return t('横{rows}道，竖{cols}道', '{cols} by {rows} lines', { cols, rows });
    },
    set: (v) => {
      const [cols, rows] = parted(v);
      return reshape(wish, { cols, rows });
    },
  });
  if (odd(r))
    toggle('board', 'palace', t('正中画九宫', 'A palace at the centre'), t('宫心和四角之间，能顺着斜线走一格', 'Stones may step along its diagonals'));

  // ---- placing ----

  const half = Math.floor(open(r) / 2);
  const hands = range(Math.max(LEAST + 1, r.loseBelow + 1), half).map((n) => paired(n, n));
  if (open(r) % 2) hands.push(paired(half + 1, half));
  const spare = open(r) - total(r);
  out.push({
    id: 'hand',
    part: 'place',
    kind: 'count',
    label: t('一家几子', 'Stones each'),
    hint: spare ? t('空出{n}个点', 'Leaves {n, plural, one {# point} other {# points}} open', { n: spare }) : t('正好丢满', 'Enough to fill the board'),
    value: paired(...r.hand),
    values: hands,
    text: (v) => {
      const [a, b] = parted(v);
      return a === b ? same(a) : t('{a}和{b}', '{a} and {b}', { a, b });
    },
    set: (v) => put({ hand: parted(v) }),
  });
  if (odd(r)) toggle('place', 'centerFirst', t('头一子丢正中', 'First stone on the centre'));
  toggle('place', 'noCorners', t('四个角不丢子', 'Nothing on the corners'), t('走子的时候才进得去', 'Stones can move there later'), (v) => reshape(wish, { noCorners: v }));
  const plain = r.lineEdge + r.lineInner + r.tigerBig + r.tigerSmall + Math.max(...r.diag) === 0;
  choose('place', 'placeMode', plain ? t('丢的时候成了方', 'A square made while placing') : t('丢的时候成了形', 'A shape made while placing'), [
    [2, t('掐，留着占点', 'Pinch, leave it dead')],
    [1, t('掐，当场拿走', 'Pinch, lift it at once')],
    [3, t('记数，丢完再掐', 'Count, pinch later')],
    [0, t('不算', 'Earns nothing')],
  ]);

  // ---- what scores ----

  const [square, , edge, inner, ...rest] = describeRule({
    ...r,
    square: 1,
    lineEdge: 1,
    lineInner: 2,
    diag: r.diag.map(() => 1),
    tigerBig: 1,
    tigerSmall: 1,
  }).find((s) => s.id === 'form')!.shapes!;
  const gain = (id: string, shape: ShapeExample, value: number, set: (v: number) => RuleSpec, least = 0, most = TAKES) =>
    out.push({
      id,
      part: 'form',
      kind: 'count',
      label: shape.name,
      shape,
      value,
      values: range(least, most),
      text: (v) => (v ? t('掐{n}子', 'takes {n}', { n: v }) : t('不算', 'off')),
      set,
    });
  gain('square', square, r.square, (v) => put({ square: v }), 1, 4);
  gain('lineEdge', edge, r.lineEdge, (v) => put({ lineEdge: v }));
  gain('lineInner', inner, r.lineInner, (v) => put({ lineInner: v }));
  const slants = r.diag.some((g) => g > 0);
  out.push({
    id: 'slants',
    part: 'form',
    kind: 'switch',
    label: t('斜线也算', 'Diagonals count'),
    hint: t('两头都要顶着边', 'From border to border'),
    value: +slants,
    values: [0, 1],
    text: (v) => (v ? t('算', 'yes') : t('不算', 'no')),
    set: (v) => (v === +slants ? wish : put({ diag: wish.diag.map((_, i) => (v ? i + 1 : 0)) })),
  });
  rest
    .filter((s) => s.kind === 'diag')
    .forEach((s, i) => {
      if (slants) gain(`diag${i}`, s, r.diag[i], (v) => put({ diag: wish.diag.map((g, k) => (k === i ? v : g)) }));
    });
  for (const s of rest) {
    if (s.kind === 'tigerBig') gain('tigerBig', s, r.tigerBig, (v) => put({ tigerBig: v }));
    if (s.kind === 'tigerSmall') gain('tigerSmall', s, r.tigerSmall, (v) => put({ tigerSmall: v }));
  }

  // ---- pinching ----

  choose('take', 'protect', t('哪些子掐得', 'Which stones may be pinched'), [
    [0, t('先掐散子', 'Loose first')],
    [1, t('只掐散子', 'Only loose')],
    [2, t('哪个都行', 'Any')],
  ]);
  toggle('take', 'surround', t('围死也能提', 'Surrounding takes stones too'), t('四面没了空点，整片提走，跟围棋一样', 'A group with no open point beside it comes off, as in Go'));

  // ---- the exchange ----

  const counted = r.placeMode === 3;
  const captures = r.placeMode === 1 || r.placeMode === 2;
  const none: [number, Text][] = crowded(r) ? [] : [[0, counted ? t('谁也不掐', 'Nobody pinches') : t('不逼', 'None')]];
  if (captures) {
    choose('press', 'press', t('丢完了，两家各掐一子', 'When placing is over, one stone each'), [
      [2, t('回回都掐', 'Always')],
      [1, t('没人掐着才掐', 'If none was pinched')],
      ...none,
    ]);
  } else if (none.length) {
    choose('press', 'press', counted ? t('两家都没记数', 'If nobody has scored') : t('丢完了', 'When placing is over'), [[1, t('各掐一子', 'One stone each')], ...none]);
  }
  if (counted) toggle('press', 'pressBonus', t('只一家记了数，多掐一子', 'One extra for a lone scorer'), t('没记数的一家，也掐一子', 'The other side still gets one'));
  if (exchanges(r))
    choose('press', 'pressFirst', t('谁先掐', 'Who pinches first'), [
      [0, t('先手', 'First player')],
      [1, t('后手', 'Second player')],
      [2, t('先成形的', 'First to score')],
    ]);

  // ---- moving ----

  choose('move', 'slide', t('一步走多远', 'How far a stone goes'), [
    [0, t('短腿', 'Short legs'), t('一步一格', 'One point at a time')],
    [1, t('长腿', 'Long legs'), t('走几格都行', 'As far as the way is clear')],
  ]);
  choose('move', 'moveFirst', t('谁先走', 'Who moves first'), [
    [0, t('先手', 'First player')],
    [1, t('后手', 'Second player')],
    ...(exchanges(r) ? ([[2, t('先掐的', 'First to pinch')]] as [number, Text][]) : []),
  ]);
  choose('move', 'repeat', t('拆开又合上，再掐一回', 'Open a shape, close it, score again'), [
    [0, t('算', 'Allowed')],
    [1, t('同形不算', 'Not the same shape')],
    [2, t('同子不算', 'Not the same stone')],
  ]);

  // ---- the end ----

  out.push({
    id: 'loseBelow',
    part: 'end',
    kind: 'count',
    label: t('剩下不够几子就输', 'Lose with fewer than'),
    hint: r.loseBelow === 1 ? t('拿光了才输', 'Only when none is left') : undefined,
    value: r.loseBelow,
    values: range(1, Math.min(LOST, Math.min(...r.hand) - 1)),
    text: (v) => t('{n}子', '{n}', { n: v }),
    set: (v) => put({ loseBelow: v }),
  });
  choose('end', 'stuck', t('轮到谁，一步也走不动', 'A side with no move left'), [
    [0, t('算输', 'Loses')],
    [2, t('再逼一回', 'Another exchange')],
    [1, t('对家让路', 'Is let out')],
  ]);
  const NEVER = 0;
  const quiet = [...new Set([5, 10, 15, 20, 30, 40, 50, r.quiet || 20])].sort((a, b) => a - b);
  out.push({
    id: 'quiet',
    part: 'end',
    kind: 'count',
    label: t('多少步没掐着就停', 'Moves without a pinch'),
    hint: r.quiet ? t('两家各走这么多步', 'By each side, before the game is stopped') : t('下到分出输赢为止', 'Play on until somebody wins'),
    value: r.quiet,
    values: [...quiet, NEVER],
    text: (v) => (v ? t('{n}步', '{n}', { n: v }) : t('不限', 'no limit')),
    set: (v) => put({ quiet: v }),
  });
  if (r.quiet)
    choose('end', 'quietResult', t('停下来', 'Then'), [
      [0, t('算和棋', 'It is a draw')],
      [1, t('子多的赢', 'Count stones left')],
      [2, t('掐多的赢', 'Count stones taken')],
    ]);
  return out;
}

/** How well the engine knows these rules, in plain words. */
export function familiar(r: RuleSpec): Text {
  const net = netFor(r);
  if (!net) return t('机器没在这样的棋盘上练过，全凭本能下。', 'The computer has never trained on such a board.');
  const { zh, en } = presetById(net.id)!;
  const rules = { zh: zh.name, en: en.name };
  return net.exact
    ? t('这就是{rules}，机器练得熟。', '{Rules}, which the computer knows well.', { rules })
    : t('机器练过{rules}，拿那套本事来下这一套。', 'The computer plays these like {rules}.', { rules });
}

/** Whether these are somebody's own rules, or just one of the sets that come with the game. */
export const isOwn = (r: RuleSpec) => !netFor(r)?.exact;
