// How the game talks about shapes. The rules page and the prompt line both take their words from here.
import type { Effect, Shape, ShapeKind } from '../engine/engine';
import type { RuleSpec } from '../engine/rules';
import type { Text } from '../i18n';
import { TERMS } from './glossary';

const t = (zh: string, en: string): Text => ({ zh, en });
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

const DIGITS = '零一两三四五六七八九';
export function zhNumber(n: number): string {
  if (n > 99) return String(n);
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
export const count = (n: number, one: string) => `${enNumber(n)} ${one}${n === 1 ? '' : 's'}`;
export const list = (names: string[], joint: string) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} ${joint} ${names[names.length - 1]}` : names.join('');
export const article = (name: string) => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;

/** Both sides odd, so that there is a point in the very middle. */
export const odd = (r: RuleSpec) => r.cols % 2 === 1 && r.rows % 2 === 1;

interface Family extends Text {
  kinds: ShapeKind[];
  /** the name in one syllable, as 连方带溜 wants it */
  clipped: string;
  /** what goes between a number and the Chinese name */
  measure: string;
  scores: (r: RuleSpec) => boolean;
}
const FAMILIES: Family[] = [
  { kinds: ['square'], zh: '方', en: 'square', clipped: '方', measure: '个', scores: (r) => r.square > 0 },
  { kinds: ['line'], zh: '溜', en: 'line', clipped: '溜', measure: '', scores: (r) => r.lineEdge + r.lineInner > 0 },
  {
    kinds: ['diag'],
    zh: '斜线',
    en: 'diagonal',
    clipped: '斜',
    measure: '条',
    scores: (r) => r.diag.slice(0, Math.min(r.cols, r.rows) - 2).some((gain) => gain > 0),
  },
  {
    kinds: ['tigerBig', 'tigerSmall'],
    zh: '老虎爪',
    en: 'tiger claw',
    clipped: '爪',
    measure: '个',
    scores: (r) => odd(r) && r.tigerBig + r.tigerSmall > 0,
  },
];
/** The sorts of shape that score under a rule set, each by its plainest name. */
export const families = (r: RuleSpec) => FAMILIES.filter((f) => f.scores(r));

/** The name of one completed shape, a noun: 方, 边溜, 四斜, 通天. */
export function shapeName({ kind, cells }: Pick<Shape, 'kind' | 'cells'>, r: RuleSpec): Text {
  switch (kind) {
    case 'square':
      return TERMS.square;
    case 'line': {
      if (r.lineEdge === r.lineInner) return TERMS.line;
      // each of the four border lines holds the first point of the board or the last
      const edge = cells[0] === 0 || cells[cells.length - 1] === r.cols * r.rows - 1;
      return edge ? TERMS.edgeLine : TERMS.innerLine;
    }
    case 'diag': {
      const n = cells.length;
      if (n === r.cols && n === r.rows) return TERMS.fullDiagonal;
      return t(`${zhNumber(n)}斜`, `diagonal of ${enNumber(n)}`);
    }
    case 'tigerBig':
      return TERMS.bigClaw;
    case 'tigerSmall':
      return TERMS.smallClaw;
  }
}

/** Shapes of one family, closed by the same stone. */
function together(f: Family, shapes: Shape[], r: RuleSpec): Text {
  const n = shapes.length;
  if (n === 1) {
    const { zh, en } = shapeName(shapes[0], r);
    return t(zh === f.zh ? `一${zh}` : zh, article(en));
  }
  // Two squares side by side have six stones. Corner to corner they have seven, and are no double square.
  if (f.kinds[0] === 'square' && new Set(shapes.flatMap((s) => s.cells)).size === 6) {
    return t(`个${TERMS.double.zh}`, article(TERMS.double.en));
  }
  return t(`${zhNumber(n)}${f.measure}${f.zh}`, count(n, f.en));
}

/**
 * All that one stone has achieved, or null if nothing counts. Shapes barred as a repeat are left out.
 *
 * The Chinese is a verb phrase and the English a noun phrase. Either can stand alone or with a player:
 * 成了一方, 老把式成了一方; "A square", "A square for the Old Hand".
 */
export function madeText({ shapes, surrounded }: Pick<Effect, 'shapes' | 'surrounded'>, r: RuleSpec): Text | null {
  const parts = FAMILIES.flatMap((f) => {
    const own = shapes.filter((s) => !s.barred && f.kinds.includes(s.kind));
    return own.length ? [{ f, ...together(f, own, r) }] : [];
  });
  const zh = [];
  const en = parts.map((p) => p.en);
  if (parts.length === 1) zh.push(`成了${parts[0].zh}`);
  if (parts.length > 1) zh.push(`连${parts.map((p) => p.f.clipped).join('带')}`);
  if (surrounded.length) {
    zh.push(`围死${zhNumber(surrounded.length)}子`);
    en.push(`${count(surrounded.length, 'stone')} surrounded`);
  }
  return zh.length ? t(zh.join('，'), capital(list(en, 'and'))) : null;
}

/**
 * Which enemy stones may not be pinched: one sentence without its full stop, true at every moment of a game.
 * It says nothing of surrounding, which lifts formed stones too.
 */
export function safeText(r: RuleSpec): Text {
  const found = families(r);
  if (!found.length) return t('对家的子，哪个都能掐', 'Any enemy stone will do');
  const zh = found.length > 2 ? '成了形' : `${found.map((f) => f.zh).join('和')}里`;
  const en = found.length > 2 ? 'a shape' : list(found.map((f) => article(f.en)), 'or');
  return [
    t(`对家还有散子，${zh}的子就掐不得`, `Loose stones first, none from ${en}`),
    t(`${zh}的子，什么时候都掐不得`, `Stones in ${en} are never taken`),
    t(`哪个子都能掐，${zh}的也不护`, `Any enemy stone will do, even one in ${en}`),
  ][r.protect];
}
