// The texts of the website, for the tool that looks after those of the game: on which page each stands, and what it is
// there. What else a translator has to know about them is in notes.ts.
import { pairs } from '../site/texts';
import type { Kind } from './pairs';

/** What a text is, by its place: the first that fits. A number stands for a thing in a row of several. */
const PLACES: [where: RegExp, kind: Kind][] = [
  [/^(?:how|rules|story|yours|front|rules:set)[.:]title$/, 'tab'],
  [/:about$/, 'found'],
  [/[.:](?:picture|pictures\.\w+)$/, 'picture'],
  [/:(?:skip|how\.form\.(?:corner|twig))$/, 'aloud'],
  [/^around:menu$/, 'top'],
  [/^around:pages\.\w+$/, 'strip'],
  [/^around:offer$/, 'offer'],
  [/^around:(?:play|resume)$|^front:see$/, 'field'],
  [/^front:lines$/, 'lines'],
  [/^front:how\.\w+\.title$|^how:kit\.title$|^yours:groups\.\w+$/, 'slip'],
  [/^front:how\.\w+\.text$|^how:shots\.\w+\.text$/, 'caption'],
  [/^how:worth$/, 'marks'],
  [/^(?:how|yours):sheet\.file$/, 'file'],
  [/^how:sheet\.(?:line|one|two|kit|rules\.\d\.\d|yours|scan)$|^yours:sheet\.(?:head|line|when|draw|done|scan)$/, 'paper'],
  [/^yours:questions\.(?:name|board|stones)\.answers$/, 'things'],
  [/\.answers$/, 'answers'],
  [/\.questions\.\w+\.ask$/, 'ask'],
  [/\.questions\.\w+\.(?:same|other|none|all|split)$/, 'answer'],
  [/\.quotes\.\d\.text$/, 'quote'],
  [/\.quotes\.\d\.from$|\.hint$|\.save$|:where\.\w+$|:set\.words$|\.tongues$/, 'note'],
  [/^front:yours\.link$|^story:now\.link$|^rules:set\.play$|^yours:(?:now\.link|said\.copy)$/, 'seal'],
  [/[.:](?:more|ground)$|^story:now\.rules$|^yours:(?:now\.rules|said\.form)$|^rules:(?:set\.(?:compare|all)|tell\.link)$|^how:learn\.link$/, 'onward'],
  [/\.link$|\.again$|:said\.(?:wipe|sure)$/, 'button'],
  [/^yours:own$/, 'label'],
  [/^yours:said\.nowhere$/, 'word'],
  [/\.title$|\.what$|^rules:key\.none$|^rules:set\.(?:story|rules|recorded|ours|sources|next)$/, 'headline'],
];

export interface OfSite {
  zh: string;
  en: string;
  /** as `site/front:how.lead` */
  at: string;
  /** the same from the inside out: site/front:how.place.text, site/front:how.place, site/front:how */
  within: string[];
  kind: Kind;
}

/** The pages in the order in which somebody comes to them. What stands on all of them goes first, because all others speak of it. */
const PAGES = ['around', 'front', 'how', 'rules', 'story', 'yours'];

export function ofSite(): OfSite[] {
  const all = pairs().map(({ place, zh, en }): OfSite => {
    const [page, ...rest] = place.split('.');
    const [file, names] = PAGES.includes(page) ? [page, rest] : ['around', [page, ...rest]];
    const where = `${file}:${names.join('.')}`;
    return { zh, en, at: `site/${where}`, within: names.map((_, i) => `site/${file}:${names.slice(0, names.length - i).join('.')}`), kind: PLACES.find(([is]) => is.test(where))?.[1] ?? 'prose' };
  });
  return PAGES.flatMap((page) => all.filter(({ at }) => at.startsWith(`site/${page}:`)));
}
