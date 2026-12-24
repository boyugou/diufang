// How the game talks about shapes. The rules page and the prompt line both take their words from here.
import type { Effect, Shape, ShapeKind } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import { listed, T, type Text } from '../i18n';
import { TERMS } from './glossary';

export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

const DIGITS = '零一两三四五六七八九';
/** 两百零五, 一百一十三: a number the way one says it, up to 999. */
export function zhNumber(n: number): string {
  if (n > 999) return String(n);
  if (n > 99) {
    const rest = n % 100;
    return `${DIGITS[Math.floor(n / 100)]}百${rest ? (rest < 10 ? '零' : rest < 20 ? '一' : '') + zhNumber(rest) : ''}`;
  }
  if (n < 10) return DIGITS[n];
  const digit = (d: number) => (d === 2 ? '二' : DIGITS[d]);
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? digit(tens) : ''}十${n % 10 ? digit(n % 10) : ''}`;
}

const SMALL = (
  'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen ' +
  'fifteen sixteen seventeen eighteen nineteen'
).split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function enNumber(n: number): string {
  if (n > 99) return String(n);
  if (n < 20) return SMALL[n];
  return TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${SMALL[n % 10]}` : '');
}
/** A number in words. Other languages write it in figures. */
export const spelled = (n: number): Text => ({ zh: zhNumber(n), en: enNumber(n), n, other: () => String(n) });

/** Both sides odd, so that there is a point in the very middle. */
export const odd = (r: RuleSpec) => r.cols % 2 === 1 && r.rows % 2 === 1;

/** What messages know a sort of shape by; `any` stands for whatever counts, where there are several sorts. */
type Sort = 'square' | 'line' | 'diagonal' | 'claw' | 'any';

/** Shapes with their article. In a sentence of another language a shape is always in this form. */
const A = {
  square: T('方', 'a square'),
  double: T('双方', 'a double square'),
  line: T('溜', 'a line'),
  edgeLine: T('边溜', 'an edge line'),
  innerLine: T('中溜', 'an inner line'),
  fullDiagonal: T('通天', 'a full diagonal'),
  bigClaw: T('大老虎爪', 'a big tiger claw'),
  smallClaw: T('小老虎爪', 'a small tiger claw'),
};
/** The words for one sort of shape. */
export interface Family {
  /** 方, "square": what a sentence puts in where English has an article of its own */
  name: Text;
  /** 方, "a square" */
  a: Text;
  /** 方, "squares" */
  many: Text;
}
const family = (is: Sort, a: Text, en: string, many: Text): Family => ({ name: { zh: a.zh, en, is, other: { ...a, is } }, a: { ...a, is }, many: { ...many, is } });
/** For rules by which several sorts count. */
export const ANY = family('any', T('形', 'a shape'), 'shape', T('形', 'shapes'));

const FAMILIES: (Family & {
  kinds: ShapeKind[];
  /** the name in one syllable, as 连方带溜 wants it */
  clipped: string;
  counted: (n: Text) => Text;
  scores: (r: RuleSpec) => boolean;
})[] = [
  {
    ...family('square', A.square, 'square', T('方', 'squares')),
    kinds: ['square'],
    clipped: '方',
    counted: (n) => T('{n}个方', '{n, plural, one {# square} other {# squares}}', { n }),
    scores: (r) => r.square > 0,
  },
  {
    ...family('line', A.line, 'line', T('溜', 'lines')),
    kinds: ['line'],
    clipped: '溜',
    counted: (n) => T('{n}溜', '{n, plural, one {# line} other {# lines}}', { n }),
    scores: (r) => r.lineEdge + r.lineInner > 0,
  },
  {
    ...family('diagonal', T('斜线', 'a diagonal'), 'diagonal', T('斜线', 'diagonals')),
    kinds: ['diag'],
    clipped: '斜',
    counted: (n) => T('{n}条斜线', '{n, plural, one {# diagonal} other {# diagonals}}', { n }),
    scores: (r) => r.diag.slice(0, Math.min(r.cols, r.rows) - 2).some((gain) => gain > 0),
  },
  {
    ...family('claw', T('老虎爪', 'a tiger claw'), 'tiger claw', T('老虎爪', 'tiger claws')),
    kinds: ['tigerBig', 'tigerSmall'],
    clipped: '爪',
    counted: (n) => T('{n}个老虎爪', '{n, plural, one {# tiger claw} other {# tiger claws}}', { n }),
    scores: (r) => odd(r) && r.tigerBig + r.tigerSmall > 0,
  },
];
/** The sorts of shape that score under a rule set, each by its plainest name. */
export const families = (r: RuleSpec): Family[] => FAMILIES.filter((f) => f.scores(r));

type Named = Pick<Shape, 'kind' | 'cells'>;

/** What a completed shape is called, or how many stones there are in a diagonal that goes by its number. */
function which({ kind, cells }: Named, r: RuleSpec): keyof typeof A | number {
  switch (kind) {
    case 'square':
      return 'square';
    case 'line': {
      if (r.lineEdge === r.lineInner) return 'line';
      // each of the four border lines holds the first point of the board or the last
      const edge = cells[0] === 0 || cells[cells.length - 1] === r.cols * r.rows - 1;
      return edge ? 'edgeLine' : 'innerLine';
    }
    case 'diag': {
      const n = cells.length;
      return n === r.cols && n === r.rows ? 'fullDiagonal' : n;
    }
    case 'tigerBig':
      return 'bigClaw';
    case 'tigerSmall':
      return 'smallClaw';
  }
}

/** The name of one completed shape, a noun that stands alone: 方, 边溜, 四斜, 通天. */
export function shapeName(s: Named, r: RuleSpec): Text {
  const w = which(s, r);
  return typeof w === 'number' ? T('{n}斜', 'diagonal of {n}', { n: spelled(w) }) : TERMS[w];
}
/** The same with an article: "a square", "an edge line". */
export function aShape(s: Named, r: RuleSpec): Text {
  const w = which(s, r);
  const is = FAMILIES.find((f) => f.kinds.includes(s.kind))!.a.is;
  return { ...(typeof w === 'number' ? T('{n}斜', 'a diagonal of {n}', { n: spelled(w) }) : A[w]), is };
}

/**
 * All that one stone has achieved, or null if nothing counts. Shapes barred as a repeat are left out.
 *
 * The Chinese is a verb phrase, everything else a noun phrase that begins with a small letter. Either can stand
 * alone or with a player: 成了一方, 老把式成了一方; "A square", "A square for the Old Hand".
 */
export function madeText({ shapes, surrounded }: Pick<Effect, 'shapes' | 'surrounded'>, r: RuleSpec): Text | null {
  const parts = FAMILIES.flatMap((f) => {
    const own = shapes.filter((s) => !s.barred && f.kinds.includes(s.kind));
    if (!own.length) return [];
    // Two squares side by side have six stones. Corner to corner they have seven, and are no double square.
    const double = own.length === 2 && f.kinds[0] === 'square' && new Set(own.flatMap((s) => s.cells)).size === 6;
    const thing = double ? A.double : own.length > 1 ? f.counted(spelled(own.length)) : aShape(own[0], r);
    return [{ f, thing, zh: (double ? '个' : own.length === 1 && thing.zh === f.a.zh ? '一' : '') + thing.zh }];
  });
  const zh = [];
  const things = parts.map((p) => p.thing);
  if (parts.length === 1) zh.push(`成了${parts[0].zh}`);
  if (parts.length > 1) zh.push(`连${parts.map((p) => p.f.clipped).join('带')}`);
  if (surrounded.length) {
    const gone = T('围死{n}子', '{n, plural, one {# stone} other {# stones}} surrounded', { n: spelled(surrounded.length) });
    zh.push(gone.zh);
    things.push(gone);
  }
  return things.length ? { ...listed(things, 'and'), zh: zh.join('，') } : null;
}

/**
 * Which enemy stones may not be pinched: one sentence without its full stop, true at every moment of a game.
 * It says nothing of surrounding, which lifts formed stones too.
 */
export function safeText(r: RuleSpec): Text {
  const found = families(r);
  if (!found.length) return T('对家的子，哪个都能掐', 'Any enemy stone will do');
  const several = found.length > 2;
  const values = {
    where: several ? '成了形' : `${found.map((f) => f.a.zh).join('和')}里`,
    shapes: several ? [ANY.a] : found.map((f) => f.a),
  };
  return [
    T('对家还有散子，{where}的子就掐不得', 'Loose stones first, none from {shapes, or}', values),
    T('{where}的子，什么时候都掐不得', 'Stones in {shapes, or} are never taken', values),
    T('哪个子都能掐，{where}的也不护', 'Any enemy stone will do, even one in {shapes, or}', values),
  ][r.protect];
}
