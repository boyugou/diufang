import type { ShapeKind } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import { passage, T as t, type Text } from '../i18n';
import { TERMS } from './glossary';
import { ANY, aShape, families, odd, shapeName, spelled } from './say';

/** A shape that scores, laid out on the rule set's own board. */
export interface ShapeExample {
  kind: ShapeKind;
  name: Text;
  /** how it is made, in a few words */
  how: Text;
  /** the points it fills, counted row by row */
  cells: number[];
  /** where the last stone arrives; only a middle stone closes a double square at one stroke */
  last: number;
  /** stones it takes */
  gain: number;
}

export interface Section {
  id: 'goal' | 'place' | 'form' | 'take' | 'press' | 'move' | 'end';
  title: Text;
  lines: Text[];
  shapes?: ShapeExample[];
}

export interface Note {
  /** true if a source says so, false if it is our own addition or our choice between sources */
  recorded: boolean;
  text: Text;
}

export interface Source {
  title: Text;
  url: string;
}

/** What belongs to a shipped rule set and cannot be read off its parameters. */
export interface Lore {
  story: Text[];
  notes: Note[];
  sources: Source[];
}

const some = (...all: (Text | false)[]) => all.filter((x) => x !== false);

/** Captures are carried out while stones are still being placed. */
const takesWhilePlacing = (r: RuleSpec) => r.placeMode === 1 || r.placeMode === 2;

function shapesOf(r: RuleSpec): ShapeExample[] {
  const { cols: w, rows: h } = r;
  const at = (row: number, col: number) => row * w + col;
  const across = (row: number) => Array.from({ length: w }, (_, col) => at(row, col));
  const out: ShapeExample[] = [];
  const add = (gain: number, kind: ShapeKind, how: Text, cells: number[], last = cells[cells.length - 1], name = shapeName({ kind, cells }, r)) => {
    if (gain > 0) out.push({ kind, name, how, cells, last, gain });
  };

  const top = Math.floor((h - 2) / 2);
  const block = (left: number, width: number) =>
    [top, top + 1].flatMap((row) => Array.from({ length: width }, (_, i) => at(row, left + i)));
  const single = t('四子占住一个小格的四角', 'Four stones on the corners of one box');
  add(r.square, 'square', single, block(Math.floor((w - 2) / 2), 2));
  const left = Math.floor((w - 3) / 2);
  const double = t(
    '两个方并排，最后一子落在中间，一下成两方',
    'Two squares side by side, closed at one stroke by a last stone in the middle',
  );
  add(r.square * 2, 'square', double, block(left, 3), at(top + 1, left + 1), TERMS.double);

  const middle = across(Math.floor(h / 2));
  if (r.lineEdge === r.lineInner) {
    const line =
      w === h
        ? t('{n}子连满一道线，横竖都行', '{N} stones filling a line from border to border, across or down', { n: spelled(w) })
        : t('自己的子连满一道线，横竖都行', 'Stones filling a line from border to border, across or down');
    add(r.lineInner, 'line', line, middle);
  } else {
    const edge = t('连满贴边的一道线', 'A line along the border, filled from end to end');
    const inner = t('连满里头的一道线', 'Any other line, filled from end to end');
    add(r.lineEdge, 'line', edge, across(0));
    add(r.lineInner, 'line', inner, middle);
  }

  for (let n = 3; n <= Math.min(w, h); n++) {
    const cells = Array.from({ length: n }, (_, i) => at(i, n - 1 - i));
    const how =
      n === w && n === h
        ? t('从角到角，斜着{n}子', '{N} stones from corner to corner', { n: spelled(n) })
        : t('斜着{n}子，两头都顶着边', '{N} stones on a slant, touching the border at both ends', { n: spelled(n) });
    add(r.diag[n - 3], 'diag', how, cells);
  }

  if (odd(r)) {
    const [row, col] = [Math.floor(h / 2), Math.floor(w / 2)];
    const claw = (dy: number, dx: number) => [
      at(row - dy, col - dx),
      at(row - dy, col + dx),
      at(row, col),
      at(row + dy, col - dx),
      at(row + dy, col + dx),
    ];
    const big = t('正中一子，四个角各一子', 'One stone on the centre and one on each corner');
    const small = t('正中一子，斜着挨它的四个点各一子', 'One stone on the centre and one on each point diagonal to it');
    add(r.tigerBig, 'tigerBig', big, claw(row, col));
    add(r.tigerSmall, 'tigerSmall', small, claw(1, 1));
  }
  return out;
}

/** What scores under a rule set, as values for the sentences below. */
interface Words {
  shapes: ShapeExample[];
  /** one completed shape, by its own name where only one kind scores */
  shape: Text;
  /** every kind that scores, with its article */
  each: Text[];
  /** the same in the plural */
  all: Text[];
}

function wordsFor(r: RuleSpec): Words {
  const found = families(r);
  return { shapes: shapesOf(r), shape: (found.length === 1 ? found[0] : ANY).name, each: found.map((f) => f.a), all: found.map((f) => f.many) };
}

type Writer = (r: RuleSpec, w: Words) => Section;

/** Who goes first where nothing else decides it. */
const PLAYER = ['first', 'second'];
/** The same in the exchange. Where the first to complete a shape leads, the second player stands in if nobody has. */
const lead = (r: RuleSpec) => PLAYER[Math.min(r.pressFirst, 1)];

const goal: Writer = (r, { shapes, all }) => {
  const values = { n: spelled(r.loseBelow), shapes: all };
  let line: Text;
  if (!shapes.length) {
    line = r.surround
      ? t(
          '把对家的子围死，就能提走；提得他{n, plural, =1 {一子不剩} other {剩下不够#子}}，你就赢。',
          'Surround enemy stones to lift them off the board, and win by leaving the enemy with {n, plural, =1 {none} other {fewer than #}}.',
          values,
        )
      : t('对家{n, plural, =1 {一子不剩} other {剩下不够#子}}，你就赢。', 'Win by leaving the enemy with {n, plural, =1 {none} other {fewer than #}}.', values);
  } else if (r.surround) {
    line = t(
      '把自己的子凑成{shapes}，就能掐掉对家的子，把他围死也能提；打得他{n, plural, =1 {一子不剩} other {剩下不够#子}}，你就赢。',
      'Make {shapes, and} to pinch enemy stones off the board, or surround them, and win by leaving the enemy with {n, plural, =1 {none} other {fewer than #}}.',
      values,
    );
  } else {
    line = t(
      '把自己的子凑成{shapes}，就能掐掉对家的子；掐得他{n, plural, =1 {一子不剩} other {剩下不够#子}}，你就赢。',
      'Make {shapes, and} to pinch enemy stones off the board, and win by leaving the enemy with {n, plural, =1 {none} other {fewer than #}}.',
      values,
    );
  }
  return { id: 'goal', title: t('怎么赢', 'The goal'), lines: [line] };
};

const place: Writer = (r, { shapes, shape, each }) => {
  const [a, b] = r.hand;
  const points = r.cols * r.rows;
  const spare = a + b - points + (r.noCorners ? 4 : 0);
  let until = r.noCorners ? 'corners' : 'full';
  if (spare < 0 || (r.placeMode === 1 && spare === 0)) until = 'empty';
  else if (r.placeMode === 1) until = 'stuck';
  const size = { cols: spelled(r.cols), rows: spelled(r.rows), points: spelled(points) };
  const hands = { a: spelled(a), b: spelled(b), until };
  const values = { shape, shapes: each };
  return {
    id: 'place',
    title: t('丢子', 'Placing'),
    lines: some(
      r.cols === r.rows
        ? t(
            '棋盘横竖各{cols}道线，交叉出{points}个点。子丢在点上，不丢在格子里。',
            'The board is {cols} lines by {rows}, which cross at {points} points. Stones go on the points, not in the boxes.',
            size,
          )
        : t(
            '棋盘横{rows}道、竖{cols}道线，交叉出{points}个点。子丢在点上，不丢在格子里。',
            'The board is {cols} lines by {rows}, which cross at {points} points. Stones go on the points, not in the boxes.',
            size,
          ),
      a === b
        ? t(
            '两家各{a}子，一人一子，轮着丢，{until, select, corners {丢到只剩四个角为止} empty {丢完手里的子为止} stuck {丢完手里的子，或者没处可丢为止} other {丢满为止}}。',
            'Each side has {a, plural, one {# stone} other {# stones}}. Take turns placing one, until {until, select, corners {only the corners are left} empty {both hands are empty} stuck {both hands are empty or no point is open} other {the board is full}}.',
            hands,
          )
        : t(
            '先手{a}子，后手{b}子，一人一子，轮着丢，{until, select, corners {丢到只剩四个角为止} empty {丢完手里的子为止} stuck {丢完手里的子，或者没处可丢为止} other {丢满为止}}。',
            'The first player has {a, plural, one {# stone} other {# stones}}, the second {b}. Take turns placing one, until {until, select, corners {only the corners are left} empty {both hands are empty} stuck {both hands are empty or no point is open} other {the board is full}}.',
            hands,
          ),
      a !== b && a !== b + 1 && t('一家先丢完了，另一家接着丢。', 'If one side runs out first, the other goes on alone.'),
      r.centerFirst > 0 && odd(r) && t('头一子要丢在正当中的点上。', 'The first stone goes on the centre point.'),
      r.noCorners > 0 &&
        t(
          '四个角不许丢子，走子的时候才进得去。',
          'Nothing may be placed on the four corners. Stones can only move into them later.',
        ),
      shapes.length > 0 &&
        [
          t(
            '丢的时候凑成了{shape, select, any {形（{shapes}）} other {{shape}}}，不算数，走子的时候才算。',
            'A {shape, select, any {shape ({shapes, or})} other {{shape}}} completed while placing earns nothing. Only moves score.',
            values,
          ),
          t(
            '丢的时候凑成了{shape, select, any {形（{shapes}）} other {{shape}}}，马上就掐。掐掉的子当场拿走，空出来的点还能再丢。',
            'Complete a {shape, select, any {shape ({shapes, or})} other {{shape}}} while placing and you pinch at once. The stone comes straight off, and its point can be used again.',
            values,
          ),
          t(
            '丢的时候凑成了{shape, select, any {形（{shapes}）} other {{shape}}}，马上就掐。可掐掉的子先不拿走，做个记号，叫“死子”。死子凑不了{shape}，却还占着那个点，谁也丢不进去。等丢完了，一起拿掉。',
            'Complete a {shape, select, any {shape ({shapes, or})} other {{shape}}} while placing and you pinch at once, but the stone stays where it is, marked dead (死子 sǐ zǐ). It is no use for making a {shape} any more, yet nobody can place on its point. When placing is over, all the dead stones come off together.',
            values,
          ),
          t(
            '丢的时候凑成了{shape, select, any {形（{shapes}）} other {{shape}}}，先不掐，只记下数。等丢完了一起算。',
            'Complete a {shape, select, any {shape ({shapes, or})} other {{shape}}} while placing and you only keep count. The pinching waits until placing is over.',
            values,
          ),
        ][r.placeMode],
    ),
  };
};

const form: Writer = (r, { shapes }) => {
  const has = (kind: ShapeKind) => shapes.some((s) => s.kind === kind);
  const only = shapes.length > 0 && shapes.every((s) => s.kind === 'square');
  return {
    id: 'form',
    title: only ? t('成方', 'Making squares') : has('square') && has('line') ? t('成方成溜', 'Making shapes') : t('成形', 'Making shapes'),
    shapes,
    lines: shapes.length
      ? some(
          t('每样值几子，凑成了就掐几子。', 'Complete one of these and you pinch as many stones as it is worth.'),
          r.placeMode
            ? t(
                '只算你刚丢下、刚走到的那一子凑成的。一子同时凑成几个，数加在一起。',
                'Only the stone you have just placed or moved can score. If it completes several at once, add them together.',
              )
            : t(
                '只算你刚走到的那一子凑成的。一子同时凑成几个，数加在一起。',
                'Only the stone you have just moved can score. If it completes several at once, add them together.',
              ),
          only &&
            t(
              '连满一道线，好些地方也算，叫“溜”。这一套不算。',
              'Filling a whole line (溜 liù) scores in many places, but not in this set.',
            ),
        )
      : [t('这一套里，凑成什么形都不掐子。', 'No shape scores in this set.')],
  };
};

const take: Writer = (r, { shapes, shape }) => ({
  id: 'take',
  title: t('掐子', 'Pinching'),
  lines: some(
    t('吃子叫“掐”。掐哪一子，由你挑。', 'Taking a stone is called pinching (掐 qiā). You choose which one.'),
    shapes.length > 0 &&
      [
        t(
          '先掐“散子”，就是{shape, select, any {哪个形里都不在的子} other {不在{shape}里的子}}。对家只要还有散子，{shape}里的子就掐不得；散子不够你掐的数，也只能掐这么些。一个散子也没有了，才能拆他的{shape}。',
          'Loose stones (散子 sǎn zǐ) go first: the ones that are not part of a {shape}. While the enemy has any, the rest are safe, and if there are fewer loose stones than you have earned, you make do with those. Only when none is loose may you break a {shape}.',
          { shape },
        ),
        t(
          '只能掐“散子”，就是{shape, select, any {哪个形里都不在的子} other {不在{shape}里的子}}。{shape}里的子，什么时候都掐不得。散子不够你掐的数，就少掐几个；一个也没有，就白成了。',
          'Only loose stones (散子 sǎn zǐ) can be pinched: the ones that are not part of a {shape}. The rest are always safe. If there are fewer loose stones than you have earned, you make do with those; if there are none, you get nothing.',
          { shape },
        ),
        t('对家的子，哪一个都能掐，{shape}里的也不护。', 'Any enemy stone may be pinched, even one in a {shape}.', { shape }),
      ][r.protect],
    r.surround > 0 &&
      (shapes.length
        ? t(
            '还能围吃，跟围棋一样。对家的子横竖连成一片，四面再没有一个空点挨着，就是围死了，整片提走，{shape}里的也不护。',
            'You can also surround, as in Go. A group of enemy stones joined across or down, with no empty point left beside it, comes off whole, and being in a {shape} does not save it.',
            { shape },
          )
        : t(
            '还能围吃，跟围棋一样。对家的子横竖连成一片，四面再没有一个空点挨着，就是围死了，整片提走。',
            'You can also surround, as in Go. A group of enemy stones joined across or down, with no empty point left beside it, comes off whole.',
          )),
    r.surround > 0 &&
      (takesWhilePlacing(r)
        ? t(
            '要有你刚丢下或走到的一子挨着，才算围死。自己走进死地不会当场没命，要等对家再来一子挨上。',
            'It takes a stone you have just placed or moved, touching the group. Walking into a dead end yourself costs nothing until the next enemy stone arrives beside you.',
          )
        : t(
            '要有你刚走到的一子挨着，才算围死。自己走进死地不会当场没命，要等对家再来一子挨上。',
            'It takes a stone you have just moved, touching the group. Walking into a dead end yourself costs nothing until the next enemy stone arrives beside you.',
          )),
    r.surround > 0 &&
      r.placeMode === 2 &&
      t(
        '丢子时围死的，也先当死子留着，丢完了再拿。',
        'Groups surrounded while placing stay on the board as dead stones too, until placing is over.',
      ),
  ),
});

const press: Writer = (r, { shapes, shape }) => {
  const name = t('这一步叫“逼子”，好腾出走路的地方。', 'This is the exchange (逼子 bī zǐ). It makes room to move.');
  const values = { first: r.pressFirst === 2 && shapes.length > 0 ? 'former' : lead(r), lead: lead(r), shape, by: r.surround ? 'both' : 'pinching' };

  let steps: Text[];
  if (r.placeMode === 3 && shapes.length) {
    steps = [
      t(
        '丢完了，按记下的数掐子。{first, select, former {先成{shape}的一家} first {先手} other {后手}}先掐，把自己的数掐完，再轮到对家。',
        'When placing is over, each side pinches as many stones as it has counted up. {first, select, former {Whoever completed the first {shape}} first {The first player} other {The second player}} goes first and takes the whole share before the other side begins.',
        values,
      ),
      r.pressBonus
        ? t(
            '要是只有一家记了数，这家多掐一子，对家也能掐一子。',
            'If only one side has scored, it pinches one more than its count, and the other side still gets one.',
          )
        : t('没记下数的一家不掐。', 'A side that has scored nothing pinches nothing.'),
      r.press
        ? t(
            '两家都没记数，就各掐一子，{lead, select, first {先手} other {后手}}先掐。',
            'If nobody has scored, each side pinches one stone, {lead, select, first {the first player} other {the second player}} first.',
            values,
          )
        : t('两家都没记数，就谁也不掐。', 'If nobody has scored, nobody pinches.'),
      name,
    ];
  } else if (!r.press) {
    steps = [
      t(
        '这一套没有“逼子”，丢完就走。',
        'There is no exchange (逼子 bī zǐ) in this set. Moving starts as soon as placing is over.',
      ),
    ];
  } else if (r.press === 2 || !takesWhilePlacing(r)) {
    steps = [
      r.placeMode === 2
        ? t(
            '丢完了，死子先拿掉，然后两家各掐对方一子，{first, select, former {先成{shape}的一家先掐，都没成就后手先掐} first {先手先掐} other {后手先掐}}。',
            'Once the dead stones are off, each side pinches one enemy stone, {first, select, former {starting with whoever completed the first {shape}, or with the second player if nobody has} first {the first player first} other {the second player first}}.',
            values,
          )
        : t(
            '丢完了，两家各掐对方一子，{first, select, former {先成{shape}的一家先掐，都没成就后手先掐} first {先手先掐} other {后手先掐}}。',
            'When placing is over, each side pinches one enemy stone, {first, select, former {starting with whoever completed the first {shape}, or with the second player if nobody has} first {the first player first} other {the second player first}}.',
            values,
          ),
      name,
    ];
  } else {
    const crowded = !r.noCorners && r.hand[0] + r.hand[1] >= r.cols * r.rows;
    steps = [
      crowded
        ? t(
            '丢子时要是谁也没{by, select, both {吃着子} other {掐着子}}，盘上就满满当当，没处走。这时候两家各掐对方一子，{first, select, former {先成{shape}的一家先掐，都没成就后手先掐} first {先手先掐} other {后手先掐}}。',
            'If nobody has {by, select, both {captured} other {pinched}} anything yet, the board is full and nothing can move, so each side pinches one enemy stone, {first, select, former {starting with whoever completed the first {shape}, or with the second player if nobody has} first {the first player first} other {the second player first}}.',
            values,
          )
        : t(
            '丢子时要是谁也没{by, select, both {吃着子} other {掐着子}}，就两家各掐对方一子，{first, select, former {先成{shape}的一家先掐，都没成就后手先掐} first {先手先掐} other {后手先掐}}。',
            'If nobody has {by, select, both {captured} other {pinched}} anything yet, each side pinches one enemy stone, {first, select, former {starting with whoever completed the first {shape}, or with the second player if nobody has} first {the first player first} other {the second player first}}.',
            values,
          ),
      name,
      t(
        '丢子时已经有人{by, select, both {吃着子} other {掐着子}}，就免了这一步。',
        'If a stone was {by, select, both {captured} other {pinched}} during placing, skip this step.',
        values,
      ),
    ];
  }
  const safe = shapes.length > 0 && r.protect !== 2 && steps.length > 1;
  return {
    id: 'press',
    title: t('逼子', 'The exchange'),
    lines: some(...steps, safe && t('哪些子掐不得，跟前面说的一样。', 'The rule about loose stones holds here too.')),
  };
};

/** Who makes the first move, without a full stop. */
function starter(r: RuleSpec, { shapes, shape }: Words): Text {
  const starts = (who: string) =>
    t('{who, select, first {先手} other {后手}}先走', '{who, select, first {The first player} other {The second player}} moves first', { who });
  if (r.moveFirst < 2) return starts(PLAYER[r.moveFirst]);
  if (!shapes.length) return starts(lead(r));
  if (r.pressFirst === 2)
    return t('先成{shape}的一家先走，都没成就后手先走', 'Whoever completed the first {shape} moves first, or the second player if nobody has', { shape });
  if (r.placeMode !== 3 || r.pressBonus) return starts(lead(r));
  if (r.press) return t('逼子时先掐的一家先走', 'Whoever pinched first in the exchange moves first');
  return t(
    '逼子时先掐的一家先走，没人掐就{lead, select, first {先手} other {后手}}先走',
    'Whoever pinched first in the exchange moves first, or {lead, select, first {the first player} other {the second player}} if nobody pinched',
    { lead: lead(r) },
  );
}

const move: Writer = (r, words) => {
  const { shapes, shape } = words;
  return {
    id: 'move',
    title: t('走子', 'Moving'),
    lines: some(
      t(
        '{start}。一人一步，轮着走，不能不走。',
        '{start}. After that, take turns, one move each. You may not pass.',
        { start: starter(r, words) },
      ),
      r.slide
        ? t(
            '子顺着线直走，前头没有子挡着，走几格都行。不能拐弯，不能跳。',
            'A stone moves along a line as far as the way is clear. It cannot turn a corner or jump.',
          )
        : t('子顺着线走，一步一格，只能走到挨着的空点上。', 'A stone moves along a line to the next point, which must be empty.'),
      r.palace > 0 &&
        odd(r) &&
        t(
          '棋盘正中有个“九宫”，里头画着斜线。宫心和宫的四角之间，能顺着斜线走一格。',
          'At the centre lies the palace (九宫 jiǔ gōng), with its diagonals drawn in. A stone may step along them between the middle of the palace and its corners.',
        ),
      shapes.length > 0 && t('走成了{shape}，马上就掐。', 'Complete a {shape} and you pinch at once.', { shape }),
      shapes.length > 0 &&
        [
          t(
            '自己的{shape}能拆开再合：这一步挪出一子，下一步走回来，又算一回。这叫“开方”。',
            'You may open a {shape} of your own and close it again: move a stone out, bring it back on your next turn, and it scores once more. This is called opening a square (开方 kāi fāng).',
            { shape },
          ),
          t(
            '走子时刚凑成的{shape}，拆开又合上不算数，换一子来合也不算。这叫“倒头方”。等你凑成别的{shape}，它才又算。',
            'Once you have completed a {shape} in this phase, opening and closing it again earns nothing, whichever stone you close it with. That is a repeat square (倒头方 dào tóu fāng). It counts again after you have completed a different one.',
            { shape },
          ),
          t(
            '走子时刚凑成{shape}的那一子，接着再凑成{shape}不算数，换个地方凑也不算。等你用别的子凑成过一回，它才又算。',
            'A stone that has just completed a {shape} in this phase earns nothing by completing another, here or anywhere else, until a different stone of yours has completed one.',
            { shape },
          ),
        ][r.repeat],
    ),
  };
};

const end: Writer = (r, { shapes, shape }) => {
  const few = r.loseBelow > 1;
  const n = spelled(r.loseBelow);
  const smallest = Math.min(...shapes.map((s) => s.cells.length));
  const least = smallest === r.loseBelow && shapes.find((s) => s.cells.length === smallest);
  // Where stones in a shape are always safe, a shape may find nothing to take, and then the count runs on.
  const idle = [
    shapes.length > 0 && (r.protect === 1 ? 'taking' : r.repeat ? 'counting' : 'completing'),
    r.surround > 0 && 'surrounding',
    r.stuck === 2 && 'exchanging',
  ].flatMap((is) => (is ? [{ zh: '', en: '', is }] : []));
  const quiet = idle.length
    ? t(
        '两家接连各走{n}步，谁也{idle, "，也", taking {没掐到子} counting {没凑成算数的{shape}} completing {没凑成{shape}} surrounding {没围死过子} other {没再逼子}}',
        'If each side makes {n, plural, one {# move} other {# moves}} in a row with nobody {idle, " or ", taking {taking a stone} counting {completing a {shape} that counts} completing {completing a {shape}} surrounding {surrounding anything} other {holding another exchange}}',
        { n: spelled(r.quiet), idle, shape },
      )
    : t('两家接连各走{n}步', 'If each side makes {n, plural, one {# move} other {# moves}} in a row', { n: spelled(r.quiet) });
  return {
    id: 'end',
    title: t('输赢', 'How it ends'),
    lines: some(
      few
        ? least
          ? t(
              '谁剩下不够{n}子，谁就输：连一个{shape}也凑不成了。',
              'A side left with fewer than {n, plural, one {# stone} other {# stones}} loses: that is too few to make even {shape}.',
              { n, shape: { ...aShape(least, r), zh: least.name.zh } },
            )
          : t('谁剩下不够{n}子，谁就输。', 'A side left with fewer than {n, plural, one {# stone} other {# stones}} loses.', { n })
        : t('谁的子一个不剩，谁就输。', 'A side with no stones left loses.'),
      r.stuck === 2 &&
        passage(
          t(
            '轮到谁走，一步也走不动，叫“撑死”。这里撑死不算输，再逼一回子：他先掐对家一子，对家再掐他一子，然后他接着走。还走不动，就再来一回。',
            'If your turn comes and none of your stones can move, you are blocked (撑死 chēng sǐ). Here that does not lose the game. There is another exchange: you pinch one enemy stone, the enemy pinches one of yours, and you go on. If you still cannot move, do it again.',
          ),
          r.protect === 1 && t('要是两家都没子可掐，才算他输。', 'Only if neither side has a stone to pinch do you lose.'),
        ),
      r.stuck === 1 &&
        passage(
          t(
            '你把对家堵得一步也走不动，叫“撑死”。这里撑死不算赢：你得拿掉自己一子，给他让路；他还走不动，就再拿一子。',
            'If the enemy’s turn comes and none of their stones can move, they are blocked (撑死 chēng sǐ). Here that does not win the game. You must lift a stone of your own to let them through, and another if that is not enough.',
          ),
          few && t('拿得自己剩下不够{n}子，输的是你。', 'If that leaves you with fewer than {n}, you lose.', { n }),
        ),
      !r.stuck &&
        t(
          '轮到谁走，一步也走不动，叫“撑死”，也算输。',
          'If it is your turn and none of your stones can move, you are blocked (撑死 chēng sǐ), and you lose.',
        ),
      !r.quiet
        ? t('步数不限，下到分出输赢为止。', 'There is no limit on moves. Play on until somebody wins.')
        : [
            t('{quiet}，就算和棋。', '{quiet}, the game is a draw.', { quiet }),
            t(
              '{quiet}，就数子：谁的子多谁赢，一样多算和棋。',
              '{quiet}, count the stones. Whoever has more of them wins, and equal numbers are a draw.',
              { quiet },
            ),
            passage(
              t(
                '{quiet}，就比谁掐的子多：多的赢，一样多算和棋。',
                '{quiet}, compare how many stones each side has taken. Whoever took more of them wins, and equal numbers are a draw.',
                { quiet },
              ),
              r.surround > 0 && t('围死的也算。', 'Surrounded stones are among them.'),
              r.stuck === 1 && t('让路拿掉的，算对家掐的。', 'A stone lifted to let the enemy through counts as taken by the enemy.'),
            ),
          ][r.quietResult],
    ),
  };
};

/** The rules in words, built from the parameters, so that a custom rule set reads as true as a shipped one. */
export function describeRule(r: RuleSpec): Section[] {
  const words = wordsFor(r);
  return [goal, place, form, take, press, move, end].map((write) => write(r, words));
}

const recorded = (zh: string, en: string): Note => ({ recorded: true, text: { zh, en } });
const ours = (zh: string, en: string): Note => ({ recorded: false, text: { zh, en } });
const source = (zh: string, en: string, url: string): Source => ({ title: { zh, en }, url });

const COUNT_RUNS_ON = ours(
  '成了形却没子可掐，步数接着数，不从头来。宁夏的规则只说二十步里谁也没成方，没说这样的算不算。这是我们定的：不然两家拆了合、合了拆，没完没了。',
  'A shape that finds nothing to take does not start the count again. The Ningxia rules speak only of twenty moves without a square, and do not say whether such a square counts. This is our own choice: otherwise two sides could open and close their shapes for ever.',
);

const ARCHIVE = 'https://web.archive.org/web';

const WIKIPEDIA = source('维基百科“方棋”', 'Wikipedia, “Fangqi” (in Chinese)', 'https://zh.wikipedia.org/wiki/方棋');
/** Where the province's gazetteer office lists its scans of the county gazetteers, one PDF for each. */
const SHELF = 'https://dfz.shaanxi.gov.cn/zslm/fzzlk/xbsxsxz/';
/** The same list; newer browsers go straight to the name of the book. */
const onShelf = (book: string) => `${SHELF}#:~:text=${book}`;
const ZHOUZHI = source(
  '《周至县志》第471页，1993年，扫描本',
  'Zhouzhi county gazetteer, p. 471, 1993 (scan, in Chinese)',
  onShelf('周至县志'),
);
const QIANXIAN = source(
  '《乾县志》第660页，2003年，扫描本',
  'Qianxian county gazetteer, p. 660, 2003 (scan, in Chinese)',
  onShelf('乾县志'),
);
const BAOJI = source(
  '《宝鸡县志》第904页，1996年，扫描本',
  'Baoji county gazetteer, p. 904, 1996 (scan, in Chinese)',
  onShelf('宝鸡县志'),
);
const QINGJIAN = source(
  '《清涧县志》第656页，2001年，扫描本',
  'Qingjian county gazetteer, p. 656, 2001 (scan, in Chinese)',
  onShelf('清涧县志'),
);
const TONGGUAN = source(
  '《潼关县志》第641页，1992年，扫描本',
  'Tongguan county gazetteer, p. 641, 1992 (scan, in Chinese)',
  onShelf('潼关县志'),
);
const BLOG = source(
  '博客《丢方-中国方棋介绍》，2014年',
  'Blog, “Diufang: an introduction”, 2014',
  'https://blog.sina.com.cn/s/blog_0e5158cc0102uyql.html',
);
const LU_ON_THE_GAME = source(
  '卢跃刚《大国寡民》，写礼泉县袁家村，注里讲丢方怎么下',
  'Lu Yuegang, “Daguo Guamin”, on the game as played in Liquan county (in Chinese)',
  `${ARCHIVE}/20030810215456/http://www.bookhome.net/jishi/other1/dggm/037.html`,
);
const LU_ON_THE_STYLES = source(
  '卢跃刚《大国寡民》，讲恬方和围方的脾气',
  'Lu Yuegang, “Daguo Guamin”, on the two ways to play (in Chinese)',
  `${ARCHIVE}/20030810215600/http://www.bookhome.net/jishi/other1/dggm/045.html`,
);
const CNR = source(
  '央广网，2019年宁夏民族运动会方棋规则',
  'China National Radio, rules of the 2019 Ningxia games',
  'http://nx.cnr.cn/xwdd/20190517/t20190517_524615793.shtml',
);
const COLLECTION = source(
  '尹卂《棋盘游戏大搜集》，2019年',
  'Yin Xun, “A Great Collection of Board Games”, 2019 (in Chinese)',
  'https://ejmoog.github.io/litdoc/ejbood/ejbood.pdf',
);
const MEMOIR = source(
  '简书《玩五道下大边》，2023年',
  'A memoir of northeastern games, Jianshu, 2023',
  'https://www.jianshu.com/p/1ae60b437363',
);

export const LORE: Partial<Record<string, Lore>> = {
  qifang: {
    story: [
      t(
        '“丢”就是把子放下去。关中的庄稼人蹲在地头，叉开手指，在土上横竖划出七道线，你丢一块土坷垃，我丢一颗杏核，这就叫“丢方”。下完一盘，抹掉再划。',
        'To 丢 (diū) is to put something down, and a 方 (fāng) is a square. Farmers in the Guanzhong plain squat at the edge of a field, spread their fingers and draw seven lines each way in the dirt. One drops clods, the other apricot stones. When the game is over they wipe it out and draw the next.',
      ),
      t(
        '边上总要围一圈人。丢得好，有人喝彩；丢臭了，有人喝倒彩，还抢着支招，多半帮着弱的那一家，看的比下的还费力。几个老哥们儿能争得面红耳赤，直到太阳落山，才回家端起一大碗油泼辣子面。',
        'A ring of onlookers soon gathers. A good stone gets a cheer, a bad one gets a groan, and there is plenty of advice, most of it for the weaker side. Watching is harder work than playing. Old friends will argue over the board, red in the face, until the sun goes down and it is time to go home for a big bowl of noodles in chilli oil.',
      ),
      t(
        '一百多年前，一支陕甘人迁到中亚，把丢方也带了去。2011年，哈萨克斯坦“陕西村”的一位老人来西安，蹲在文昌门外，跟户县来的乡党下丢方，一个用木棍，一个用石子。他笑着说：“真个是国际游戏。”',
        'When people from Shaanxi and Gansu fled to Central Asia in the 1870s and 80s, the game went with them. In 2011 an old man from a “Shaanxi village” in Kazakhstan came to Xi’an, squatted down outside the city wall and played a man from Huxian, sticks against pebbles. “It really is an international game,” he laughed.',
      ),
    ],
    notes: [
      recorded(
        '头一子丢正中；丢时成方就掐，掐掉的子做记号、占着点；丢满了两家各掐一子；双方掐两子；先掐散子；撑死算输。都见一篇专讲丢方的博客。',
        'From one blog that sets out the whole game: the first stone on the centre, pinched stones marked and left on their points, a stone off each side once the board is full, two for a double square, loose stones first, and a blocked side losing.',
      ),
      recorded(
        '先丢的多一子、后走，见《周至县志》。走几格，周至、户县都是开局前讲好：走到底叫“长腿”，走一格叫“短腿”。蓝田也这么叫。这里用长腿。',
        'The first player has the extra stone and moves second, says the Zhouzhi county gazetteer. In Zhouzhi and in Huxian it is agreed beforehand how far a stone may go: “long legs” for any distance, “short legs” for one step. Lantian has the same two names. This set uses long legs.',
      ),
      ours(
        '丢子时成了方，陇县是当场就吃，白水是等丢满了再按方数一起掐。这里照那篇博客，当场就掐。',
        'When a square comes up while placing, Longxian takes a stone at once, while Baishui waits until the board is full and then pinches one for every square. This set does as the blog says and pinches at once.',
      ),
      ours(
        '一溜掐几子，各地不一样：陇县掐一子，潼关掐两子，周至掐两子或三子；那篇博客一处说连几子掐几子，一处说掐三子；《安康文化》说最常见的下法“不带周、线”，看来是干脆不算。这里取三子。',
        'What a full line takes differs from place to place: one stone in Longxian, two in Tongguan, two or three in Zhouzhi. The blog has as many as the line is long in one passage and three in another. Ankang Culture calls the commonest form today one “without lines”, so there they seem to take nothing at all. Three is our choice.',
      ),
      ours(
        '那篇博客写的是少于三子才输，理由是“不可能成方”。可三子也成不了方，所以这里不够四子就输。白水的县志说，下到一家“无力成方”就完，也是这个意思。宝鸡县、武功不一样，吃光才算。',
        'The blog has you lose with fewer than three stones, because a square is then impossible. It is just as impossible with three, so here the line is four. In Baishui, too, a game ends when one side can no longer make a square. In Baoji county and in Wugong it goes on until every stone is gone.',
      ),
      recorded(
        '两家都吃不着了，就数子，子多的赢，《陕西省志》讲的“成方”是这样；千阳2024年的比赛限时，也是剩子多的赢。宝鸡、咸阳的好几本志书只说末了看子多子少，没说数的是剩下的，还是掐到手的。陇县又是一样：比谁成的方和溜多。',
        'When neither side can take any more, count the stones, and whoever has more of them wins. So says the provincial gazetteer of 成方 (chéng fāng), its name for the game, and a contest held against the clock in Qianyang in 2024 went to whoever had more stones left. Several gazetteers around Baoji and Xianyang only say that the numbers decide in the end, not whether that means stones left or stones taken. In Longxian it is the squares and lines made that count.',
      ),
      ours(
        '等几步才数，没有查到。这里等两家接连各走二十步，谁也没成形。二十步见宁夏的比赛规则，那篇博客的字句跟它一样，判的却是和棋。',
        'How many moves to wait, we could not find. Here it is twenty each without a shape. The twenty is from the Ningxia rules, and the blog has it in the very same words, but there it means a draw.',
      ),
    ],
    sources: [
      BLOG,
      ZHOUZHI,
      LU_ON_THE_GAME,
      LU_ON_THE_STYLES,
      source(
        '《陕西省志·体育志》第154页，1995年，讲“成方”，扫描本',
        'Shaanxi provincial gazetteer, volume on sports, p. 154, 1995, on 成方 (scan, in Chinese)',
        'https://dfz.shaanxi.gov.cn/zslm/fzzlk/xbsxsz/#:~:text=体育志',
      ),
      source(
        '《陇县志》第863页，1993年，扫描本',
        'Longxian county gazetteer, p. 863, 1993 (scan, in Chinese)',
        onShelf('陇县志'),
      ),
      TONGGUAN,
      source(
        '户县（第477页）、蓝田（第609页）、白水（第627页）、武功（第759页）、宝鸡县（第904页）的县志，也都有扫描本',
        'The gazetteers of Huxian (p. 477), Lantian (p. 609), Baishui (p. 627), Wugong (p. 759) and Baoji county (p. 904), in the same place (scans, in Chinese)',
        SHELF,
      ),
      source(
        '《安康文化》“浅谈陕西民间棋种——丢方（二）”（原页已经没了，只见到摘录）',
        '“Diufang, a folk game of Shaanxi, part two”, Ankang Culture (page gone, seen only in extract)',
        'http://dfz.shaanxi.gov.cn/sqzlk/dqcs/dacswz/aks_16206/akwh20164/201702/t20170221_899100.html',
      ),
      source(
        '康老三的博客，讲关中人蹲着下丢方',
        'Kang Laosan’s blog, on the art of squatting in Guanzhong',
        'https://blog.wenxuecity.com/myblog/82033/202501/8673.html',
      ),
      source(
        '《宝鸡日报》2021年8月27日，讲丁方',
        'Baoji Daily, 27 August 2021',
        'https://bjrb.joyhua.cn/bjrb/20210827/html/content_20210827007002.htm',
      ),
      source(
        '《宝鸡日报》2024年3月5日，千阳的丁方比赛',
        'Baoji Daily, 5 March 2024, on the contest in Qianyang',
        'https://bjrb.joyhua.cn/bjrb/20240305/html/content_20240305004007.htm',
      ),
      source(
        '《三秦都市报》2011年8月13日，“丢方”成了“国际游戏”',
        'Sanqin Metropolis Daily, 13 August 2011',
        `${ARCHIVE}/20150402140256/http://ent.163.com/11/0813/09/7BB1TI4400032DGD.html`,
      ),
      WIKIPEDIA,
    ],
  },

  wufang: {
    story: [
      t(
        '五道线，二十五个点，丢方里的小盘。《周至县志》管它叫“五花”，管七道线的叫“七花”，规矩写在一处。',
        'Five lines each way and twenty-five points: the small board of the family. The Zhouzhi county gazetteer sets it beside the seven-line game and describes the two together.',
      ),
      t('盘小子少，几分钟见输赢。头一回下，就从这里开始。', 'With so few stones, a game takes minutes. If you have never played, start here.'),
    ],
    notes: [
      recorded(
        '先丢的十三子、后走，后丢的十二子、先走；成方掐一子，双方掐两子；开走以前两家各掐一子，留一条“活路”。都见《周至县志》。',
        'From the Zhouzhi county gazetteer: thirteen stones against twelve, the second player moving first, one stone for a square and two for a double square, and a stone off each side before moving, to leave a way out.',
      ),
      ours(
        '县志里连满一线也算，叫“龙”，掐两子或三子。这里不算，好让头一回下的人只盯着方。',
        'The gazetteer also scores a full line, which it calls a dragon, at two or three. It is left out here so that a beginner has one thing to watch for.',
      ),
      ours(
        '县志还说，五花多下“带斜”，可没写斜着怎么算。这里没有斜线。',
        'It adds that this board was mostly played “with slants”, but not how they worked, so there are none here.',
      ),
      ours(
        '死子占点、先掐散子、不够四子就输，都照七方。',
        'Dead stones, loose stones first and the losing line of four all follow Guanzhong Seven.',
      ),
      ours(
        '走不动了怎么办，县志没写。它说开走以前各掐一子，是给两家留“活路”；堵死对家就算赢，不合这个意思。这里照山东的五虎棋，再逼一回子。',
        'What becomes of a blocked side is not written down. The gazetteer says that the exchange is there to leave both sides a way out, and winning by shutting the other one in would not be in that spirit. Here, as in Five Tigers, there is another exchange.',
      ),
      ours(
        '各走二十步没成方就停，也照七方；可七方数的是剩下的子，这里比的是谁掐得多。先手多丢一子，盘大不打紧，在这小盘上一子就能定输赢：机器自己跟自己下，数剩下的子，先手十盘赢九盘。潼关和陕北的清涧也是比掐到手的子，不过那里下的是七道线、六道线。',
        'Stopping after twenty quiet moves each also follows Guanzhong Seven. But there the stones left are counted, and here the stones taken. Whoever begins has one stone more, and on so small a board one stone decides: when the computer played itself and counted what was left, the first player won nine games in ten. The stones taken decide in Tongguan, too, and in Qingjian in northern Shaanxi, though on seven lines and on six.',
      ),
    ],
    sources: [ZHOUZHI, BLOG, TONGGUAN, QINGJIAN],
  },

  shiwufang: {
    story: [
      t(
        '横竖各十五道，两百二十五个点，一家一百一十来个子，是这里头最大的盘。关中的志书我们翻了近八十本，最大的写到十三道，十五道的一本也没有。是会下的乡党捎话来说：他们那搭丢的就是这么大。',
        'Fifteen lines each way, 225 points and well over a hundred stones a side: the largest board here. We went through nearly eighty gazetteers of Guanzhong, and not one of them goes beyond thirteen lines. We have this size from people who play it: where they come from, they say, the board is that large.',
      ),
      t(
        '大盘倒是有记载。《乾县志》数丢方的名目，七方、九方，还有十一方、十三方，后头这两样就叫“大方”。礼泉也下十三方，《宝鸡县志》里还有“十二大方”。',
        'Large boards as such are on record. The gazetteer of Qianxian county lists the game with seven, nine, eleven and thirteen lines, and calls the last two 大方 (dà fāng), the great squares. In Liquan they play on thirteen as well, and the gazetteer of Baoji county has a great board of twelve.',
      ),
      t(
        '规矩跟五方差不多，下起来可是两回事。光丢子就得两百来手，这头掐着，那头又起了方；走开了，一子能从地这头溜到那头。急不得，一盘就是一后晌。',
        'The rules are much those of Little Five, but it is another game altogether. Placing alone takes over two hundred turns, and while you pinch in one corner a square grows in the next. Once stones move, one can slide from end to end of the board. Take your time: a game can fill an afternoon.',
      ),
    ],
    notes: [
      recorded(
        '七道、九道、十一道、十三道的盘，见《乾县志》。它还说，下到最后“以数目的多少分胜负”。',
        'Boards of seven, nine, eleven and thirteen lines are in the Qianxian gazetteer. It adds that in the end the numbers decide.',
      ),
      recorded(
        '礼泉的丢方有五方、七方、十三方，下法写在一处：丢满了，两家各拿掉对家一子，再走；成一方吃一子，方拆开又合上，还能吃；谁一子不剩，谁输。见卢跃刚《大国寡民》。',
        'In Liquan the game has five, seven or thirteen lines, and the writer Lu Yuegang describes them together: fill the board, take one stone off each other, then move. A square takes one stone, and one more when it is opened and closed again. Whoever has no stone left has lost.',
      ),
      ours(
        '《乾县志》没说数的是剩下的子，还是掐到手的。这里数剩下的。两样算法只差先手多丢的那一子，盘这么大，一子不打紧。',
        'The Qianxian gazetteer does not say whether the numbers that decide are those of the stones left or of the stones taken. Here it is the stones left. The two differ only by the one stone more that the first player puts down, and on so large a board that hardly matters.',
      ),
      ours(
        '十五道的盘，书上没有查到。规矩也只听说跟小盘差不多，所以别的都照五方：丢满为止，成方掐一子，先掐散子，不够四子就输，走不动再逼一回子。',
        'No book we know of has a board of fifteen lines, and of its rules we have only heard that they are much the same. So everything else follows Little Five: fill the board, one stone for a square, loose stones first, a loss below four stones, and another exchange for a side that cannot move.',
      ),
      ours(
        '一家一百一十三子，一家一百一十二子，刚好把盘丢满，这是照小盘推出来的。各走二十步没成方才数子，也跟七方一样。',
        'The 113 stones against 112, just enough to fill the board, are worked out from the smaller ones. The wait of twenty quiet moves each before counting is that of Guanzhong Seven.',
      ),
      ours(
        '你们那搭要是不一样，在“自家规矩”里改，也给我们说一声。',
        'If you play it differently, change it under “House rules”, and tell us about it.',
      ),
    ],
    sources: [QIANXIAN, LU_ON_THE_GAME, BAOJI, ZHOUZHI],
  },

  qiafang: {
    story: [
      t(
        '华县就是今天的渭南市华州区。那里的瓜坡镇故城村，以掐方出名。县非遗中心的展板上说，村里四十岁上下的男子，“无人不会”。2011年，“掐方竞技”列进了县里的非遗名录。',
        'Huaxian is now the Huazhou district of Weinan. Its village of Gucheng is known for this game: a display by the county heritage office says there is not a man of forty or so there who cannot play. The county put it on its heritage list in 2011.',
      ),
      t(
        '《华县志》里叫“下方”。它说，清末民初，各村下象棋、下方的人“甚众”，方盘是在地上自己划的，“类似围棋”。',
        'The county gazetteer calls it 下方 (xià fāng). In the last years of the empire and the first of the Republic, it says, a great many people in the villages played it, on boards that they drew on the ground, much like Go.',
      ),
      t(
        '它的棋盘正中画着“九宫”，跟象棋的一样，子在里头还能走斜线。走子一步一格，急不得。',
        'Its board has a palace drawn at the centre, as in Chinese chess, where stones may also move along the diagonals. Everything goes one step at a time.',
      ),
    ],
    notes: [
      recorded(
        '头一子丢正中、棋盘正中画斜线，见华县非遗中心的展板。九宫里能走斜线，见维基百科。',
        'The first stone on the centre, and the slanted lines around it, are on the display panel of the county heritage office. That stones may move along those lines is in Wikipedia.',
      ),
      recorded(
        '方掐一子，双方两子，溜三子；成形的子掐不得；丢时谁也没掐着才逼子，后手先掐、先走；一步一格；剩下三子就算输。见百度百科“关中掐方棋”。',
        'From the Baidu encyclopedia: one, two and three stones for a square, a double square and a line; formed stones never taken; an exchange only if nobody has pinched, second player first; one step at a time; and three stones left is a loss.',
      ),
      ours(
        '掐掉的子当场拿走、空点还能再丢，是我们的理解，百科没写。华县的展板说“下满盘后开始掐方”，照这话，丢的时候就不该掐。',
        'Lifting a pinched stone at once, so that its point can be used again, is our reading; the encyclopedia does not say. The panel has the pinching start “once the board is full”, which would mean none at all while placing.',
      ),
      ours(
        '走不动了、都吃不着了怎么办，两处都没写。撑死算输，照宁夏；最后数子，照陕西别处；各走二十步才数，步数也是借宁夏的。',
        'Neither source says what happens to a blocked side, or when neither side can take any more. Losing when blocked follows Ningxia, counting the stones follows other places in Shaanxi, and the wait of twenty moves each is from Ningxia again.',
      ),
      COUNT_RUNS_ON,
    ],
    sources: [
      source(
        '华县非物质文化遗产保护中心《掐方简介》展板',
        '“About Qiafang”, display panel, Huaxian heritage office',
        `${ARCHIVE}/20150402130012/http://www.hxshadow.com/upfiles/content/282-2010610164253545.jpg`,
      ),
      source(
        '华县第二批非物质文化遗产名录，2011年',
        'Huaxian’s second heritage list, 2011',
        `${ARCHIVE}/20150402133905/http://www.huaxian.gov.cn/html/20117/n544810831.html`,
      ),
      source(
        '《华县志》第554页，1992年，扫描本',
        'Huaxian county gazetteer, p. 554, 1992 (scan, in Chinese)',
        onShelf('华县志'),
      ),
      source(
        '百度百科“关中掐方棋”（只见到摘录）',
        'Baidu encyclopedia, “Guanzhong Qiafang” (seen only in extract)',
        'https://baike.baidu.com/item/关中掐方棋/782479',
      ),
      WIKIPEDIA,
    ],
  },

  ningxia: {
    story: [
      t(
        '宁夏人管它叫“下方”。田间地头，村庄拐角，冬天尤其多。海原一位老人说，下方就是“解个心慌，凑个热闹”。花儿里也这么唱：“漫一段花儿下一盘方，解一解阿哥的心慌。”',
        'In Ningxia they call it 下方 (xià fāng), playing squares. You see it at the edge of a field or on a village corner, most of all in winter. People play, says an old farmer in Haiyuan, to ease the heart and join the fun, and a local folk song agrees: “Sing a verse of hua’er, play a game of squares, and soothe the lad’s restless heart.”',
      ),
      t(
        '1984年起，宁夏体育局把各县的下法归拢到一处，定成一套规则，跟着就在固原办了头一回比赛。1986年起，它成了全区民族运动会的项目。',
        'In 1984 the regional sports office began to gather the county versions into one set of rules, and the first tournament soon followed in Guyuan. Since 1986 the game has been an event at the region’s ethnic games.',
      ),
    ],
    notes: [
      recorded(
        '七道线乘八道线，各二十八子；丢子时只记方数，丢满了一起提；只一家成方的，多提一子；先提的先走；先掐散子；“倒头方”不算；撑死算输。见2019年的比赛规则。',
        'From the rules of the 2019 games: seven lines by eight, twenty-eight stones each, squares only counted while placing and paid out together, one extra if only one side has any, whoever removes first moving first, loose stones first, no repeat squares, and a blocked side losing.',
      ),
      recorded(
        '剩下三子就输，见海原县文化馆和《棋盘游戏大搜集》。比赛规则写的是少于三子才输。',
        'That three stones left is already a loss is in a text by the Haiyuan county cultural centre and in Yin Xun’s collection. The rules of the games put the line at fewer than three.',
      ),
      recorded('一步走几格不限，见维基百科和《棋盘游戏大搜集》。', 'That a stone may go any distance is in Wikipedia and in Yin Xun’s collection.'),
      ours(
        '记载只说走回原处不算。换一子来合也不算、凑成别的方才又算，是我们补的。',
        'The sources only rule out moving straight back. That another stone cannot close the square either, and that a different square clears it, are our additions.',
      ),
      ours(
        '《棋盘游戏大搜集》还记着一条“禁手”：从提子到头一回合走完，每一手都得给对家留一个成方的机会。这里没有。',
        'Yin Xun’s collection records one more rule: during the exchange and the first round of moves, every turn must leave the enemy at least one way to make a square. It is not used here.',
      ),
      ours(
        '比赛规则说“20步内”谁也没成方算和棋，没说两家怎么算。这里各算二十步。',
        'The rules of the games call a draw after twenty moves without a square, but do not say how the two sides are counted. Here each side gets twenty.',
      ),
      ours(
        '原来的棋盘是横七竖八，这里转了个方向，下起来一样。',
        'The board is usually drawn seven lines high and eight wide. It is turned on its side here, which changes nothing in play.',
      ),
    ],
    sources: [
      CNR,
      source(
        '海原县文化馆《海原回族民间游戏——方棋》，2013年',
        'Haiyuan county cultural centre, 2013',
        `${ARCHIVE}/20150402120915/http://hywhg.cn.roowei.com/news/newid-667654.html`,
      ),
      source(
        '国际在线《中国之窗》，2010年，讲宁夏方棋',
        'China Radio International on Ningxia Fangqi, 2010',
        `${ARCHIVE}/20160304135236/http://gb.cri.cn/1321/2010/06/11/1427s2883239.htm`,
      ),
      COLLECTION,
      WIKIPEDIA,
    ],
  },

  xinjiang: {
    story: [
      t(
        '新疆也叫“下方”。上世纪七八十年代，乌鲁木齐二道桥一带到处是棋摊，看下方的人围得里外三圈。石子、砖块都能当子，乡下连羊粪蛋也行。',
        'In Xinjiang, too, it goes by 下方 (xià fāng). In the 1970s and 80s there were street boards all around Erdaoqiao in Ürümqi, with crowds three rings deep. Pebbles and bits of brick made the stones, and out in the country even sheep droppings would do.',
      ),
      t(
        '要连赢三盘才算真赢，叫“一梭”。连输三盘的，对手会笑他“半步子”。棋高的一方，常常让对手先下。',
        'You have to win three games in a row to win at all; that is a 一梭 (yì suō). Lose three in a row and you are a 半步子 (bàn bù zi), a half-stepper. The stronger player often lets the other go first.',
      ),
      t(
        '2006年它在昌吉定名“新疆方棋”，第二年列进了自治区第一批非遗名录。',
        'It was given the name Xinjiang Fangqi in Changji in 2006, and joined the region’s first heritage list the year after.',
      ),
    ],
    notes: [
      recorded(
        '先手二十五子，后手二十四子；方掐一子，六子两方叫“塔子”，掐两子；边溜两子，中溜三子；走不动的一方输，成不了方的一方也输。见兵团在线2024年介绍的现行规则。',
        'From the current rules, as reported in 2024: twenty-five stones against twenty-four; one stone for a square and two for a double square, there called a 塔子 (tǎ zi), a tower; two for an edge line and three for an inner one; and a loss for the side that cannot move or can no longer make a square.',
      ),
      recorded(
        '后手先走；只能掐散子，方里的子掐不得。见《棋盘游戏大搜集》。天山网也说，吃的是“不成方”的子。',
        'The second player moves first, and only loose stones can be taken, never those in a square: from Yin Xun’s collection. The 2005 report, too, speaks only of taking stones that are not in a square.',
      ),
      recorded(
        '丢子时只记方数，丢满了一起提，先成方的先提；只一家成方的，多提一子；走几格不限；“倒头方”不算。见维基百科，它引的是宁夏海原的文章。',
        'From Wikipedia, whose own source is a text from Haiyuan in Ningxia: squares only counted while placing and paid out together, whoever made the first square removing first, one extra if only one side has any, any distance in one move, and no repeat squares.',
      ),
      ours(
        '《棋盘游戏大搜集》里，丢子时成方当场就吃，溜不分边上中间，一律三子。这两处没有照它。',
        'In Yin Xun’s collection squares capture at once while placing, and any line takes three, on the edge or not. This set follows it in neither.',
      ),
      ours(
        '溜也跟方一样，丢时先记、丢满再提，里头的子掐不得：记载里只说了方，这是我们推的。各走二十步算和棋，借自宁夏；新疆的规则只说，两家都成不了方就是“和方”。',
        'A line is treated like a square, counted while placing and safe from being taken. The sources say so only of squares; the rest is our inference. The twenty-move draw is borrowed from Ningxia. The Xinjiang rules only say that the game is drawn when neither side can make a square.',
      ),
      COUNT_RUNS_ON,
    ],
    sources: [
      source(
        '兵团在线《智运会上的新疆方棋，你小时候玩过吗？》，2024年',
        'Bingtuan Online on the current rules, 2024',
        'https://www.btzx.com.cn/web/2024/9/30/ARTI1727692487430255.html',
      ),
      source(
        '天山网《新疆方棋 天地纵横有一“方”》，2005年',
        'Tianshan Net on the street boards of Ürümqi, 2005',
        `${ARCHIVE}/20140306043246/http://www.ts.cn/GB/channel3/19/200512/29/213573.html`,
      ),
      COLLECTION,
      WIKIPEDIA,
    ],
  },

  yanan: {
    story: [
      t(
        '延安叫“搁方”，也叫“滴方”“结方”。下雨天闲着，地头歇着，更多是在野地里放羊放牛的时候，平出一小块地，画上线，两个人拿柴棍和石块就下起来了。',
        'In Yan’an the game is 搁方 (gē fāng), setting down squares. People play it on rainy days, on breaks in the fields, and above all while out minding sheep and cattle: level a patch of ground, draw the lines and start, sticks against pebbles.',
      ),
      t(
        '搁方有好几种。六道线的这一种叫“成方”，不好搁也不好走，多是大人下。孩子们爱玩简单些的，像狼吃娃、补裤裆。',
        'There are several kinds. This one, on six lines, is 成方 (chéng fāng), making squares. It is one of the hard ones, played mostly by grown-ups. The young prefer simpler games, such as Wolf Eats the Child.',
      ),
    ],
    notes: [
      recorded(
        '丢子时先记着，丢满再掐；边溜掐一子，中溜掐两子；方和溜里的子“不允许掐去”；两家都没成，各去一子；后手先走，一步一格；子少得凑不成方了，就得认输。见延安地情网。',
        'From the Yan’an local records site: shapes counted while placing and pinched for afterwards; one stone for an edge line and two for an inner one; no pinching of stones in a square or a line; one stone off each side if neither has any; the second player moving first, one step at a time; and conceding once you have too few stones to make a square.',
      ),
      ours(
        '把对家堵死了，延安地情网写的是“需掐舍自己的一子，才能走步”，没说清是哪一家舍。维基百科读成堵人的一家，安徽界首的方棋也是这么下的，这里照它。同在陕北的清涧，六道线的叫“放六”，却是走不动的一家拿掉自己的子。',
        'When a side is blocked, the Yan’an text says that one “must give up a stone of one’s own before moving on”, but not who. Wikipedia takes it to be the side that did the blocking, which is how they play in Jieshou, Anhui, and so does this set. In Qingjian, also in northern Shaanxi and also on six lines, it is the blocked side that lifts stones of its own.',
      ),
      ours(
        '谁先掐，原文没有写。维基百科说，六道线这样的棋盘都是先手先掐，这里照它。各走二十步算和棋，是我们补的。',
        'Who pinches first is not written down. On boards with an even number of lines, says Wikipedia, it is the first player, and so it is here. The twenty-move draw is our addition.',
      ),
      COUNT_RUNS_ON,
    ],
    sources: [
      source(
        '延安地情网《民间游戏》，2012年',
        'Yan’an local records, “Folk games”, 2012',
        `${ARCHIVE}/20160304110620/http://www.yadqw.cn/mfms/mfxs/201205/t20120503_377827.htm`,
      ),
      QINGJIAN,
      COLLECTION,
      WIKIPEDIA,
    ],
  },

  liuzhou: {
    story: [
      t(
        '淮河两岸叫“六洲棋”，也写作“六州棋”，鲁南叫“搁六”，费县叫“安六”。横竖画上六道线，找些石子、泥团、树枝就下。',
        'Along the Huai River it is 六洲棋 or 六州棋 (both liù zhōu qí), in southern Shandong 搁六 (gē liù), in Feixian 安六 (ān liù). Draw six lines each way, pick up some pebbles, mud balls or twigs, and play.',
      ),
      t(
        '淮南有个说法：明朝末年，一家姓蔡的渔民闲时解闷，拿渔网当棋盘，贝壳当棋子，下出了这种棋。',
        'In Huainan they say that a fishing family named Cai invented it to pass the time at the end of the Ming dynasty, with a net for a board and shells for stones.',
      ),
      t(
        '台儿庄的汪庄村，大约三分之一的人都会下，妇女也会。有八十岁的老人，一玩就是半天。',
        'In Wangzhuang, a village near Tai’erzhuang, about a third of the people can play, women included, and there are players of eighty who will sit over a board for half a day.',
      ),
    ],
    notes: [
      recorded(
        '成方掐一子，六子连满一线掐两子；丢子时先拿草棍押住，丢满了再拿走；后手先走；一子来回成方不算。见《牛城晚报》的一篇回忆。',
        'From a memoir in an evening paper of Xingtai, Hebei: one stone for a square and two for a line of six, pinched stones pinned with a straw until the board is full, the second player moving first, and no scoring to and fro with one stone.',
      ),
      recorded(
        '先掐散子，对家没有散子了才拆他的形；丢子时谁也没掐着，就互相去掉一子。见《枣庄晚报》写台儿庄的《搁六》。',
        'Loose stones first, formed ones only when nothing else is left, and a stone off each side if nobody has pinched while placing: from an article on the game in Tai’erzhuang.',
      ),
      recorded('一步一格，少于四子就输。见费县网。', 'One step at a time, and fewer than four stones loses: from a local site in Feixian.'),
      ours(
        '一子来回成方，费县是算的，还当成高手的巧局。这里照《牛城晚报》那篇，不算。',
        'In Feixian the to-and-fro stone does score, and setting one up is the mark of a strong player. This set follows the Xingtai memoir instead.',
      ),
      ours(
        '谁先掐：费县和河南周口都是后手，这里照它们。维基百科说，六道线这样的棋盘都是先手。',
        'In Feixian, and in Zhoukou in Henan, the second player pinches first, and so it is here. Wikipedia gives it to the first player on any board with an even number of lines.',
      ),
      ours(
        '走不动了怎么办，说法不一。费县说，刚开走就没处走，那就再掐一回；这里走到什么时候都这么办。《牛城晚报》那篇里，走不动的一家拿掉自己一子，接着走。',
        'Accounts differ on a blocked side. In Feixian, if the side to begin has nowhere to go, both pinch once more; here that holds at any time. In the Xingtai memoir a blocked side lifts one of its own stones and plays on.',
      ),
      ours(
        '两家都吃不着了算和棋，《枣庄晚报》也这么写；各等二十步，是我们定的。',
        'The Tai’erzhuang article, too, calls it a draw when neither side can take any more; waiting twenty moves each is our own.',
      ),
    ],
    sources: [
      source(
        '《牛城晚报》2010年2月20日《搁六洲》',
        'Niucheng Evening News, Xingtai, 20 February 2010',
        `${ARCHIVE}/20150403050005/http://www.xtrb.cn/epaper/ncwb/html/2010-02/20/content_166547.htm`,
      ),
      source(
        '《枣庄晚报》2017年7月13日《搁六：中华棋类的鼻祖》',
        'Zaozhuang Evening News, 13 July 2017',
        'http://epaper.632news.com/zzwb/page/26/2017-07/13/21/2017071321_pdf.pdf',
      ),
      source(
        '费县网《安六棋》，2013年',
        'Feixian local site, “Anliu”, 2013',
        `${ARCHIVE}/20160306175823/http://www.feixianwang.com/article-107-1.html`,
      ),
      source(
        '中安在线《草根六洲棋》，2022年',
        'Anhui News on Liuzhou chess in Huainan, 2022',
        'http://ah.anhuinews.com/hn/wh/202203/t20220308_5858540.html',
      ),
      COLLECTION,
      WIKIPEDIA,
    ],
  },

  wuhu: {
    story: [
      t(
        '这是山东庄稼人的棋。诸城叫“五大棍”，新泰叫“五周”，威海叫“五福”，临沂、日照叫“五虎棋”。一道线连满五子就是一条“大棍”，有些高手说它最有杀伤力。',
        'This is a farmers’ game from Shandong. In Zhucheng it is 五大棍 (wǔ dà gùn), five big sticks, in Xintai 五周 (wǔ zhōu), in Weihai 五福 (wǔ fú), five blessings, and around Linyi and Rizhao 五虎 (wǔ hǔ), five tigers. A full line of five is a “big stick”, and some strong players call it the deadliest shape there is.',
      ),
      t(
        '最得意的局面叫“来回悠”：一颗子在两个形中间来回走，去也掐一子，回也掐一子，像荡秋千。',
        'The best thing that can happen to you is a 来回悠 (lái huí yōu): one stone going to and fro between two shapes, pinching on the way out and again on the way back, like a child on a swing.',
      ),
      t(
        '有个棋友办的网站，规则末了写着：“宁失子，不失势；宁失子，不失先。”丢一颗子不要紧，位置和先手不能丢。',
        'One players’ website ends its rules with a word of advice: better to lose a stone than your position, and better to lose a stone than the initiative.',
      ),
    ],
    notes: [
      recorded(
        '丢子时成了形就掐，死子占着点，丢满了再拿；谁也没掐着才逼子，后手先；走不动了，再逼一回子；先掐散子。见五虎棋网站。',
        'From the players’ own site: shapes score while placing, pinched stones keep their points until the board is full, an exchange only if nobody has pinched, second player first, another one when a side is blocked, and loose stones before formed ones.',
      ),
      recorded(
        '方一子，三斜两子，四斜三子，连满一线四子，通天五子；下到对家的子少得什么形也凑不成，就赢了。见威海市档案馆的《威海老风俗》。',
        'From the city archives of Weihai: one stone for a square, two and three for the diagonals of three and four, four for a line, five for a full diagonal, and a win once the enemy has too few stones to make anything.',
      ),
      recorded(
        '有三子就还凑得成三斜，所以不够三子才算输。《棋盘游戏大搜集》也这么写。',
        'Three stones can still make a diagonal, so the line is fewer than three. Yin Xun’s collection says the same.',
      ),
      ours(
        '掐几子，各处不一样。五虎棋网站说，不论成什么形，都只掐一子。',
        'The numbers vary from place to place. On the players’ own site every shape takes just one stone, whatever its size.',
      ),
      ours(
        '丢完谁先走，说法也不一。五虎棋网站前后对不上，《棋盘游戏大搜集》要看丢子时成没成形。这里一律后手先走。',
        'Who moves first varies too. The players’ site contradicts itself, and Yin Xun makes it depend on whether anything was formed while placing. Here it is always the second player.',
      ),
      ours(
        '两家都成不了形算和棋，那个网站也这么写；各等二十步，是我们定的。再逼子的时候，走不动的一家先掐、掐完接着走，也是我们定的。',
        'The site, too, calls it a draw when neither side can make a shape; waiting twenty moves each is our own. So is the order in a later exchange: the blocked side pinches first, and then moves.',
      ),
    ],
    sources: [
      source('五虎棋网站的规则说明', 'Rules on wuhuqi.com, the players’ own site', 'https://www.wuhuqi.com/Home/Readme'),
      source(
        '威海市档案馆《威海老风俗·民间游戏》，2026年（搜狐转载）',
        'Weihai city archives, “Old customs of Weihai: folk games”, 2026 (reposted on Sohu)',
        'https://www.sohu.com/a/992870280_121106991',
      ),
      COLLECTION,
      WIKIPEDIA,
    ],
  },

  dabian: {
    story: [
      t(
        '东北叫“下大边”。松原的说法是，女真首领完颜阿骨打和主将完颜希尹，照着围棋琢磨出来的。',
        'In the northeast they call it 下大边 (xià dà biān), playing the big edge. In Songyuan the story goes that the Jurchen chief Aguda and his general Xiyin worked it out from Go.',
      ),
      t(
        '也有人说，它是从山东的五虎棋来的，闯关东的时候传到了东北。两样棋盘一样，掐子的数不同，这里还多了两种老虎爪。',
        'Others say that it comes from Shandong’s Five Tigers, carried north by migrants. The board is the same, the counting is different, and there are two tiger claws besides.',
      ),
    ],
    notes: [
      recorded(
        '七种棋式各掐几子，丢子时先圈住、丢满了再拿，后手先走，横竖一步。见松原文化网。',
        'From a cultural site in Songyuan: what each of the seven shapes takes, pinched stones ringed until the board is full, and the second player moving first, one step across or down.',
      ),
      recorded(
        '谁也没成，就各拿对方的子，见前郭县政府网。它写的是“一子或二子”，这里取一子。',
        'If nobody has made anything, each side takes a stone or two, says the Qianguo county site. Here it is one.',
      ),
      ours(
        '前郭把通天和大老虎爪算五子。这里照松原，算四子。',
        'Qianguo counts five for a full diagonal and for the big tiger claw. This set follows Songyuan, with four.',
      ),
      ours(
        '松原说子拿尽了才输，前郭说下到子少得成不了棋为止。这里不够三子就输，因为两子什么也成不了。',
        'In Songyuan you play until one side has nothing left, in Qianguo until it has too few to make a shape. Here that means fewer than three, since two stones can make nothing.',
      ),
      ours(
        '一篇东北人的回忆说，退一步再回来重成同一个形不算。这里算。',
        'A memoir from the northeast says that stepping out of a shape and straight back does not score again. Here it does.',
      ),
      ours(
        '先掐散子是照那篇回忆；散子没有了，它说由对家自己舍一子，这里由你挑。走不动了再逼一回子，是照五虎棋；各走二十步算和棋，是我们定的。',
        'Loose stones first also comes from that memoir. When nothing is loose it lets the owner choose which stone to give up; here you choose. Another exchange for a blocked side follows Five Tigers, and the twenty-move draw is our own.',
      ),
    ],
    sources: [
      source(
        '松原文化网《满族的“大边棋”》，2011年',
        'Songyuan culture site, “The Manchu game of Dabian”, 2011',
        `${ARCHIVE}/20150924112641/http://www.sywhw.org.cn/cjsywhc/mmwh/informations/20110307/26143.shtml`,
      ),
      source(
        '前郭县政府网《传统体育——棋类》，2005年',
        'Qianguo county, “Traditional sports: board games”, 2005',
        `${ARCHIVE}/20150924083553/http://www.qianguo.gov.cn/zjqg/wh/wh/ctty/200508/20050812101613.html`,
      ),
      MEMOIR,
      WIKIPEDIA,
    ],
  },

  weifang: {
    story: [
      t(
        '丢方有两种下法，开局前讲好。“围方”能把对家的子围死提走，“恬方”不围。卢跃刚写礼泉县的书里说过两样的脾气：恬方“斗而不逼，留有余地”，围方却要杀个“你死我活”。',
        'There are two ways to play, and you agree on one before the first stone. In 围方 (wéi fāng) you may surround stones and lift them; in 恬方 (tián fāng), the quiet game, you may not. Lu Yuegang, in his book on Liquan county, knows both tempers: the quiet game is a contest that never crowds you and leaves you some room, and the other is a fight to the death.',
      ),
      t(
        '可围方到底怎么下，《周至县志》只留了一句：“围方用围棋规则。”几时提，方里的子护不护，都没写。关中别的志书，没有一本提到围方。这一套，是我们照着这句话试着拟的。你老家要是还有人这么下，请告诉我们，我们照着改。',
        'As for how the surrounding works, the Zhouzhi gazetteer leaves a single line: “围方 uses the rules of Go.” When stones come off, and whether a square protects them, it does not say, and none of the other gazetteers mentions surrounding at all. This set is our attempt to play by that line. If people still play it where you come from, tell us how, and we will put it right.',
      ),
    ],
    notes: [
      recorded(
        '丢方里有围方这一路，卢跃刚《大国寡民》和《周至县志》都提到；用围棋的规则，是县志写的。',
        'Both Lu Yuegang and the Zhouzhi gazetteer mention a surrounding form of the game. That it goes by the rules of Go is in the gazetteer.',
      ),
      recorded(
        '先丢的多一子、后走；走几格事先讲好；方掐一子，双方掐两子。见《周至县志》。',
        'The extra stone for the first player, the second player moving first, the distance agreed beforehand, and one stone for a square and two for a double square are all in the gazetteer.',
      ),
      ours(
        '四面没了空点、又有你刚下的一子挨着，就整片提走；成了方的也不护；自己走进死地不算死；丢子时也能围。都是我们拟的。',
        'Groups with no empty point beside them come off when an enemy stone arrives; squares give no protection; stepping into a dead end is not fatal by itself; and all this applies while placing too. We made these rules up.',
      ),
      ours(
        '掐掉的子当场拿走，也是我们定的。七方是留着占点。',
        'Lifting pinched stones at once is our choice as well. In Guanzhong Seven they stay and block their points.',
      ),
      ours(
        '溜掐三子、不够四子就输、撑死算输，各走二十步没动静就数子，都照七方。',
        'Three for a line, the losing line of four, losing when blocked, and counting stones after twenty quiet moves each all follow Guanzhong Seven.',
      ),
    ],
    sources: [LU_ON_THE_GAME, LU_ON_THE_STYLES, ZHOUZHI, WIKIPEDIA],
  },
};
