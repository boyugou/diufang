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
