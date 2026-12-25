// What a phone or a computer says about the game once a browser has installed it: the name below the icon, a line in the
// question whether to install it, and what the icon offers when it is held. public/manifest.webmanifest is for whoever plays
// in Chinese or has not chosen yet. Every other language has one of its own, made by every build. They begin at the same
// address, so a browser takes all of them for the same app, and renames it when the language of the game changes.
import { readFileSync } from 'node:fs';
import { languageOf, type Lang } from '../src/languages';
import { nameOf } from './apps';
import { inWords, spoken } from './early';

/** All of these stand in the game as well, where they are translated. */
export const SAID = {
  about: { zh: '丢方：关中的地头棋', en: 'Diufang, a game from the fields of Guanzhong' },
  fresh: { zh: '开局', en: 'New game' },
  today: { zh: '今天的残局', en: 'Today’s puzzle' },
};

function manifest(l: Lang) {
  const { shortcuts, screenshots, ...all } = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  const say = { ...inWords('en', SAID), ...inWords(l, SAID) };
  const { tag, rtl } = languageOf(l);
  return {
    ...all,
    name: nameOf(l),
    short_name: nameOf(l),
    description: say.about,
    lang: tag,
    ...(rtl && { dir: 'rtl' }),
    // The picture of a phone has Chinese on it, the other one no words at all.
    screenshots: ['narrow', 'wide'].map((form_factor) => ({ ...screenshots[1], form_factor })),
    shortcuts: [say.fresh, say.today].map((name, i) => ({ name, url: shortcuts[i].url, icons: shortcuts[i].icons })),
  };
}

/** The files, by their names. index.html and src/ui/app.tsx know how these are made. */
export const manifests = (): Record<string, string> =>
  Object.fromEntries(
    spoken()
      .filter((l) => l !== 'zh')
      .map((l) => [`manifest.${l}.webmanifest`, JSON.stringify(manifest(l))]),
  );
