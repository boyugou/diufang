// The files in which Apple's systems and Android look for the name of the game and for their own sentences about it,
// one for each language. They are written by `npm run texts update` and never by hand. That they are there also tells
// the systems, and the App Store, which languages the game speaks.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SYSTEM } from '../src/content/phone';
import { keyOf } from '../src/i18n';
import { languageOf, type Lang } from '../src/languages';
import type { Owns } from './translations';

/** The name under the icon. The characters of the game mean something to whoever reads Chinese; everybody else gets the sound of them. */
const NAMES: Partial<Record<Lang, string>> = { zh: '丢方', hant: '丟方' };
/** What the systems call a language where it is not what we call it. Chinese without a script is that of the mainland, and Android has the old sign for Indonesian. */
const APPLE: Partial<Record<Lang, string>> = { zh: 'zh-Hans', hant: 'zh-Hant' };
const ANDROID: Partial<Record<Lang, string>> = { en: '', hant: '-b+zh+Hant', id: '-in' };
export const appleTag = (l: Lang) => APPLE[l] ?? l;
export const nameOf = (l: Lang) => NAMES[l] ?? languageOf(l).game ?? 'Diufang';

type Name = keyof typeof SYSTEM;
/** What a language says there. Without what it lacks, the systems take the English. `own` is null for the two in the source. */
const say = (l: Lang, own: Owns | null, name: Name) => (own ? own.get(keyOf(SYSTEM[name].zh, SYSTEM[name].en))?.text : SYSTEM[name][l as 'zh' | 'en']) || null;

/** Every file for one language, by where it belongs. */
export function appFiles(l: Lang, own: Owns | null): [string, string][] {
  const name = nameOf(l);
  const strings: [string, string | null][] = [
    ['CFBundleName', name],
    ['CFBundleDisplayName', name],
    ['NSHumanReadableCopyright', say(l, own, 'licence')],
    ['NSCameraUsageDescription', say(l, own, 'camera')],
    ['NSLocalNetworkUsageDescription', say(l, own, 'network')],
    ['NSPhotoLibraryAddUsageDescription', say(l, own, 'photos')],
  ];
  const save = say(l, own, 'save');
  // The two signs that Android's files give a meaning of their own.
  const plain = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, "\\'");
  // Another language that has no name of its own for the game takes the one of the file without a language.
  const named = l === 'en' || name !== 'Diufang';
  return [
    [`apple/App/${appleTag(l)}.lproj/InfoPlist.strings`, strings.map(([key, s]) => (s ? `${key} = ${JSON.stringify(s)};\n` : '')).join('')],
    [
      `android/res/values${ANDROID[l] ?? `-${l}`}/strings.xml`,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${named ? `  <string name="name">${plain(name)}</string>\n` : ''}${save ? `  <string name="save">${plain(save)}</string>\n` : ''}</resources>\n`,
    ],
  ];
}

export function writeApps(root: string, l: Lang, own: Owns | null) {
  for (const [path, text] of appFiles(l, own)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
