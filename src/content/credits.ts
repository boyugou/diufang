// Whose work is in the app. The licences of the libraries ask for these lines to go along with every copy.
import signals from '../../node_modules/@preact/signals/LICENSE?raw';
import preact from '../../node_modules/preact/LICENSE?raw';
import three from '../../node_modules/three/LICENSE?raw';
import ours from '../../NOTICE?raw';
import { version } from '../../package.json';
import { languageOf, type Lang, type Script } from '../languages';

export { version };
export const SOURCE = 'https://github.com/boyugou/diufang';
/** Two pages in one: it begins in Chinese, and `IN_ENGLISH` leads to where it goes on in English. */
export const PRIVACY = `${SOURCE}/blob/main/PRIVACY.md`;
export const IN_ENGLISH = '#diufang-collects-nothing';
export const SITE = 'https://boyugou.github.io/diufang/';

const PHILOSOPHER = ['Philosopher', 'Source Sans 3'];
/** The two fonts of every script that has some of its own, as scripts/fonts.py takes them. */
export const LETTERS: Record<Script, string[]> = {
  latin: PHILOSOPHER,
  vietnamese: PHILOSOPHER,
  cyrillic: PHILOSOPHER,
  greek: ['Arima', 'Source Sans 3'],
  arabic: ['Mirza', 'Noto Sans Arabic'],
  devanagari: ['Eczar', 'Noto Sans Devanagari'],
  thai: ['Thasadith', 'Noto Sans Thai Looped'],
  japanese: ['Kaisei Tokumin', 'Noto Sans JP'],
  korean: ['Song Myung', 'Noto Sans KR'],
  traditional: ['LXGW WenKai TC', 'Noto Sans TC'],
};
export const lettersOf = (languages: Lang[]): string[] => [
  ...new Set(
    languages.flatMap((l) => {
      const { script } = languageOf(l);
      return script ? LETTERS[script] : [];
    }),
  ),
];

// (© comes from these files. It stands here so that scripts/fonts.py finds it.)
const by = (licence: string) => /^Copyright.*$/m.exec(licence)![0];
/** The three libraries are under the same licence, whose text begins after the line that says whose it is. */
const text = three.slice(three.indexOf('Permission is hereby')).trim();

export const NOTICES = [
  `${ours.trim()}\nhttps://www.apache.org/licenses/LICENSE-2.0`,
  ...[
    ['three.js', three],
    ['Preact', preact],
    ['Preact Signals', signals],
  ].map(([name, licence]) => `${name}\n${by(licence)}`),
  text.replace(/([^\n])\n(?=[^\n])/g, '$1 '),
].join('\n\n');
