// How much room words take in the fonts of the site. A page is written before any window is there, but how long its words
// are is known, so the styles can be told: a heading is as large as lets its longest word stand in its column, and the
// menu has as many names in it as fit.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { widthsOf } from '../scripts/letters';
import type { Script } from '../src/languages';
import { filesOf, type Kind } from './faces';

const known = new Map<string, Map<number, number>>();
/** The letters of one or more files of site/fonts, or of the game as long as a script has none there. */
function letters(key: string, files: () => string[]) {
  let all = known.get(key);
  if (!all) known.set(key, (all = new Map(files().flatMap((f) => [...widthsOf(f)]))));
  return all;
}
const at = (folder: string, file: string) => join(process.cwd(), folder, `${file}.woff2`);
const ofScript = (kind: Kind, script?: Script) =>
  letters(`${script}-${kind}`, () => {
    const own = filesOf(kind, script).map((f) => at('site/fonts', f)).filter((f) => existsSync(f));
    const game = at('src/assets/fonts', `${script}-${kind}`);
    return own.length ? own : script && existsSync(game) ? [game] : [];
  });

/** What stands above, below or around a letter, and what cannot be seen at all. */
const NOTHING = /[\p{Mn}\u00ad\u200b-\u200f\u2060\u2066-\u2069]/u;
const SQUARE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uff60]/;
/** A space and a hyphen where no line ends. */
const KEPT: Record<string, string> = { '\u00a0': ' ', '\u2011': '-' };
/** How wide a text is, as a part of the size it is written in. */
export function widthOf(text: string, kind: Kind, script?: Script): number {
  const [own, chinese] = [ofScript(kind, script), ofScript(kind)];
  let sum = 0;
  for (const c of text) {
    const code = (KEPT[c] ?? c).codePointAt(0)!;
    // Letters that none of our fonts has come from the machine: as wide as most.
    sum += NOTHING.test(c) ? 0 : (own.get(code) ?? chinese.get(code) ?? (SQUARE.test(c) ? 1 : 0.6));
  }
  return sum;
}
/** The same for the names of the languages. */
export function widthOfName(text: string): number {
  const own = letters('names', () => [at('src/assets/fonts', 'names')]);
  return [...text].reduce((sum, c) => sum + (NOTHING.test(c) ? 0 : (own.get(c.codePointAt(0)!) ?? (SQUARE.test(c) ? 1 : 0.6))), 0);
}

const THAI = new Intl.Segmenter('th', { granularity: 'word' });
/** Nothing stands between the words of Thai. A browser finds them like this, except where a sign that nobody sees holds a name together. */
export function thai(text: string): string[] {
  const out: string[] = [];
  for (const { segment, isWordLike } of THAI.segment(text)) {
    if (out.length && (!isWordLike || /[\u2060(“]$/.test(out[out.length - 1]))) out[out.length - 1] += segment;
    else out.push(segment);
  }
  return out;
}
/** The widest piece of a heading that no line can part, or all of it if it stands in `one` line. It is given as it stands on the page. */
export function longest(html: string, script?: Script, one = false): number {
  const text = html
    .replace(/<w?br>/g, '\u200b')
    .replace(/<span class="word">([^<]+)<\/span>/g, (_, word: string) => word.replace(/-/g, '\u2011'))
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:amp|lt|gt);/g, '&');
  const pieces = one ? [text] : text.split(/[ \n\u00ad\u200b]|(?<=[-–—])/).flatMap((piece) => (script === 'thai' ? thai(piece) : piece));
  return Math.max(...pieces.map((piece) => widthOf(piece, 'display', script)));
}
