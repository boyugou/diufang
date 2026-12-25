// The files in which Apple's systems and Android look for the name of the game and for their own sentences about it, and the
// Android app for what it says where there can be no game, one for each language. They are written by `npm run texts update` and never by hand. That they are there also tells
// the systems, and the App Store, which languages the game speaks.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { notices, SYSTEM } from '../src/content/phone';
import { keyOf, type Text } from '../src/i18n';
import { languageOf, type Lang } from '../src/languages';
import type { Owns } from './translations';

/** The name under the icon. The characters of the game mean something to whoever reads Chinese; everybody else gets the sound of them. */
const NAMES: Partial<Record<Lang, string>> = { zh: '丢方', hant: '丟方' };
/** What the systems call a language where it is not what we call it. Chinese without a script is that of the mainland, and Android has the old sign for Indonesian. */
const APPLE: Partial<Record<Lang, string>> = { zh: 'zh-Hans', hant: 'zh-Hant' };
const ANDROID: Partial<Record<Lang, string>> = { en: '', hant: '-b+zh+Hant', id: '-in' };
export const appleTag = (l: Lang) => APPLE[l] ?? l;
export const nameOf = (l: Lang) => NAMES[l] ?? languageOf(l).game ?? 'Diufang';

/** What a language says there. Without what it lacks, the systems take the English. `own` is null for the two in the source. */
const say = (l: Lang, own: Owns | null, t: Text) => (own ? own.get(keyOf(t.zh, t.en))?.text : t[l as 'zh' | 'en']) || null;

/** What only the phone knows, by the signs for which Android puts it in. The names in curly brackets are part of the sentences. */
const VALUES: Record<string, string> = { name: '%1$s', version: '%2$s', oldest: '%3$s' };
const NOTICES = notices('{name}', '{version}', '{oldest}');

/** Every file for one language, by where it belongs. */
export function appFiles(l: Lang, own: Owns | null): [string, string][] {
  const name = nameOf(l);
  const strings: [string, string | null][] = [
    ['CFBundleName', name],
    ['CFBundleDisplayName', name],
    ['NSHumanReadableCopyright', say(l, own, SYSTEM.licence)],
    ['NSCameraUsageDescription', say(l, own, SYSTEM.camera)],
    ['NSLocalNetworkUsageDescription', say(l, own, SYSTEM.network)],
    ['NSPhotoLibraryAddUsageDescription', say(l, own, SYSTEM.photos)],
  ];
  const phone: [string, string | null][] = [
    // Another language that has no name of its own for the game takes the one of the file without a language.
    ['name', l === 'en' || name !== 'Diufang' ? name : null],
    ['save', say(l, own, SYSTEM.save)],
    ...Object.entries<Text>(NOTICES).map(([id, t]): [string, string | null] => [id, say(l, own, t)]),
  ];
  // The signs that Android's files give a meaning of their own.
  const plain = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/['"]/g, '\\$&').replace(/\{(\w+)\}/g, (_, value: string) => VALUES[value.toLowerCase()]);
  return [
    [`apple/App/${appleTag(l)}.lproj/InfoPlist.strings`, strings.map(([key, s]) => (s ? `${key} = ${JSON.stringify(s)};\n` : '')).join('')],
    [
      `android/res/values${ANDROID[l] ?? `-${l}`}/strings.xml`,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${phone.map(([id, s]) => (s ? `  <string name="${id}">${plain(s)}</string>\n` : '')).join('')}</resources>\n`,
    ],
  ];
}

export function writeApps(root: string, l: Lang, own: Owns | null) {
  for (const [path, text] of appFiles(l, own)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
