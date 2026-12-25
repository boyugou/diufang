import { signal } from '@preact/signals';

export type Page = 'home' | 'setup' | 'game' | 'rules' | 'story' | 'learn' | 'puzzles' | 'position' | 'records' | 'review' | 'rubbing' | 'settings' | 'scenery' | 'online' | 'moving';
const PAGES: Page[] = ['home', 'setup', 'game', 'rules', 'story', 'learn', 'puzzles', 'position', 'records', 'review', 'rubbing', 'settings', 'scenery', 'online', 'moving'];

export interface Route {
  page: Page;
  /** which rule set, lesson, puzzle or record, or what it brings along */
  id?: string;
}

/** A link that was cut off in the middle of a letter stands for itself. */
function plain(id: string) {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

/** What the browser keeps with every page of the visit, also over a reload. */
interface Trail {
  /** the address of the page one came from, if it was one of ours */
  from?: string;
  /** the address of this page, while the one that is shown is for others */
  own?: string;
  /** what the page is about, where the address does not say it */
  about?: unknown;
}
const trail = () => (history.state ?? {}) as Trail;
const address = (page: Page, id?: string) => (page === 'home' ? '#/' : `#/${page}${id ? '/' + encodeURIComponent(id) : ''}`);
const here = () => trail().own || location.hash || '#/';

// The address after the # is the state, so the back button works, also from a file.
function read(): Route {
  const [page, id] = here().replace(/^#\/?/, '').split('/');
  return PAGES.includes(page as Page) ? { page: page as Page, id: id ? plain(id) : undefined } : { page: 'home' };
}
export const route = signal<Route>(read());

/** Pages that fill the screen to its edges, with no room for larger text: the menu, and everything that happens on the board. */
export const fills = ({ page, id }: Route) => page === 'home' || page === 'game' || page === 'position' || (!!id && (page === 'learn' || page === 'puzzles' || page === 'review' || page === 'rubbing'));

export function go(page: Page, id?: string, replace = false, about?: unknown) {
  const hash = address(page, id);
  if (hash !== here()) {
    if (replace) history.replaceState({ from: trail().from, about } satisfies Trail, '', hash);
    else history.pushState({ from: here(), about } satisfies Trail, '', hash);
  }
  route.value = { page, id };
}
/** What was given along on the way to this page. It is still there after a reload. */
export const about = () => trail().about;
/**
 * Shows an address that opens this page on any device, for browsers that pass on whatever address is there.
 * On this one the page stays what it is, also after a reload.
 */
export function passable(page: string) {
  const own = here();
  if (location.hash !== `#/${page}`) history.replaceState({ ...trail(), own } satisfies Trail, '', `#/${page}`);
}
/** One page back, or home if this is where the visit began. */
export function back() {
  if (trail().from) history.back();
  else go('home', undefined, true);
}
/** To a page that belongs above this one: back, if that is where one came from, or else in place of this one. */
export function up(page: Page, id?: string) {
  if (trail().from === address(page, id)) history.back();
  else go(page, id, true);
}
/**
 * Whether the player is on this page. One that was left stays on screen a little longer, and on a slow
 * machine it even begins its work only then; but the board belongs to the next one.
 */
export const on = (page: Page, id?: string) => route.value.page === page && (id === undefined || route.value.id === id);
/** Does something in a while, unless the player has left this page by then. Returns how to call it off. */
export function later(page: Page, f: () => void, ms: number) {
  const t = setTimeout(() => on(page) && f(), ms);
  return () => clearTimeout(t);
}

/** Browsers announce one step back or forward twice, as popstate and as hashchange. */
function follow() {
  const next = read();
  const { page, id } = route.value;
  if (next.page !== page || next.id !== id) route.value = next;
}
window.addEventListener('popstate', follow);
window.addEventListener('hashchange', follow);
