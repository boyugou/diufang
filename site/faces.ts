// The fonts of the site: files of site/fonts, cut down to the characters that stand on its pages. fonts.mjs makes them
// and writes the list that is read here.
//
//   display-letters, sans-letters     a to z, figures and marks: what English is written with, and what others have of it
//   display-quoted, sans-quoted       Chinese words that stand on the pages of other languages
//   display-front, sans-front         what the Chinese front page needs beside these
//   display-rest, sans-rest           the rest of the Chinese
//   earth                             丢方, as it is carved into the ground
//   greek-display, greek-sans         the two that every other script has for itself. Those with thousands of characters
//                                     are in two files, korean-sans-front and korean-sans-rest. They have Latin letters
//                                     and figures, too, for a whole word is always in one hand; only Arabic, Hindi and
//                                     Thai have none, see JOINED in scripts/fonts.py
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Script } from '../src/languages';

const FONTS = join(process.cwd(), 'site/fonts');
/** Which characters are in which file. */
export const covered = (): Record<string, string> => JSON.parse(readFileSync(join(FONTS, 'fonts.json'), 'utf8'));

export type Kind = 'display' | 'sans';
/** Of a script, or of Chinese and English if there is none. */
export const filesOf = (kind: Kind, script?: Script): string[] => Object.keys(covered()).filter((f) => `${f}-`.startsWith(`${script ? `${script}-` : ''}${kind}-`));

/** What the pages in a script may have to fetch, and by which name the styles know it. */
export function facesFor(script?: Script): { file: string; family: string; chars: string }[] {
  const all = covered();
  const of = (family: string, files: string[]) => files.map((file) => ({ file, family, chars: all[file] }));
  const chinese = (kind: Kind) => filesOf(kind).filter((f) => !script || /-(?:letters|quoted)$/.test(f));
  return [
    ...(script ? [...of('Own Display', filesOf('display', script)), ...of('Own Sans', filesOf('sans', script))] : []),
    ...of('Display', chinese('display')),
    ...of('Sans', chinese('sans')),
    ...of('Earth', ['earth']),
  ];
}

/** U+4E00-4E02,U+4E09 */
export function range(chars: string) {
  const codes = [...chars].map((c) => c.codePointAt(0)!).sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const c of codes) {
    const last = runs[runs.length - 1];
    if (last && c === last[1] + 1) last[1] = c;
    else runs.push([c, c]);
  }
  const hex = (n: number) => n.toString(16).toUpperCase();
  return runs.map(([a, b]) => `U+${hex(a)}${b > a ? `-${hex(b)}` : ''}`).join(',');
}
