import { beforeEach, expect, it, vi } from 'vitest';

/** One tab of a browser, as far as the game uses it: its addresses, and what is kept with each of them. */
let entries: { url: URL; state: unknown }[];
let at: number;
const hears = new Map<string, Set<() => void>>();
const say = () => ['popstate', 'hashchange'].forEach((e) => hears.get(e)?.forEach((f) => f()));

const lands = (href: string) => {
  [entries, at] = [[{ url: new URL(href), state: null }], 0];
  const { protocol, origin, pathname } = new URL(href);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('phone', undefined);
  vi.stubGlobal('addEventListener', (e: string, f: () => void) => void hears.set(e, (hears.get(e) ?? new Set()).add(f)));
  vi.stubGlobal('location', {
    protocol,
    origin,
    pathname,
    get hash() {
      return entries[at].url.hash;
    },
    // a link in the page, or an address somebody types
    set hash(hash) {
      entries.splice(++at, Infinity, { url: new URL(hash, entries[at - 1].url), state: null });
      say();
    },
  });
  vi.stubGlobal('history', {
    get state() {
      return entries[at].state;
    },
    pushState: (state: unknown, _: string, url: string) => void entries.splice(++at, Infinity, { url: new URL(url, entries[at - 1].url), state }),
    replaceState: (state: unknown, _: string, url: string) => void (entries[at] = { url: new URL(url, entries[at].url), state }),
    back() {
      if (at) at--;
      say();
    },
  });
};
/** The game as it starts at the address that is there. */
const start = async () => (vi.resetModules(), hears.clear(), await import('../src/ui/route'));
const hash = () => entries[at].url.hash;

beforeEach(() => lands('https://example.org/play/'));

it('shows an address for others, and stays the page it is', async () => {
  let r = await start();
  r.go('records');
  r.go('review', 'a1');
  r.passable('review/Pcode');
  expect(hash()).toBe('#/review/Pcode');
  expect(r.route.value).toEqual({ page: 'review', id: 'a1' });
  // A reload finds the player's own game again, not a stranger's.
  r = await start();
  expect(r.route.value).toEqual({ page: 'review', id: 'a1' });
  r.go('rules', 'wufang');
  r.back();
  expect(r.route.value).toEqual({ page: 'review', id: 'a1' });
  expect(hash()).toBe('#/review/Pcode');
  // Said again, it changes nothing.
  r.passable('review/Pcode');
  r.up('records');
  expect(r.route.value).toEqual({ page: 'records' });
  expect([hash(), at]).toEqual(['#/records', 1]);
});

it('knows its own pages by their own addresses', async () => {
  const r = await start();
  r.go('review', 'a1');
  r.passable('review/Pcode');
  r.go('rubbing', 'a1');
  r.passable('review/Pcode');
  expect(r.route.value).toEqual({ page: 'rubbing', id: 'a1' });
  // Where it is already, it does not go again.
  r.go('rubbing', 'a1');
  expect(at).toBe(2);
  r.up('review', 'a1');
  expect([at, r.route.value.page]).toEqual([1, 'review']);
});

it('takes a link at its word', async () => {
  const r = await start();
  r.go('online');
  r.passable('online/Dmine');
  location.hash = '#/online/Dtheirs';
  expect(r.route.value).toEqual({ page: 'online', id: 'Dtheirs' });
  r.back();
  expect(r.route.value).toEqual({ page: 'home', id: undefined });
});

it('gives up the address with the page it belonged to', async () => {
  let r = await start();
  r.go('puzzles');
  r.go('puzzles', 'one');
  r.passable('puzzles/one-for-all');
  r.go('puzzles', 'two', true);
  expect(hash()).toBe('#/puzzles/two');
  r = await start();
  expect(r.route.value).toEqual({ page: 'puzzles', id: 'two' });
  r.up('puzzles');
  expect([hash(), at]).toEqual(['#/puzzles', 1]);
});

it('keeps what a page is about with its address', async () => {
  let r = await start();
  r.go('game');
  r.go('rules', 'own', false, { rows: 5 });
  r = await start();
  expect([r.route.value.id, r.about()]).toEqual(['own', { rows: 5 }]);
  r.go('rules', 'wufang', true);
  expect(r.about()).toBeUndefined();
  r.go('rules', 'own', true, { rows: 6 });
  r.go('setup');
  expect(r.about()).toBeUndefined();
  r.back();
  expect(r.about()).toEqual({ rows: 6 });
});

it('knows which addresses others can open', async () => {
  const { linkTo, reachable } = await import('../src/net/share');
  expect([reachable(), linkTo('setup')]).toEqual([true, 'https://example.org/play/#/setup']);
  const { homepage } = (await import('../package.json')).default;
  // The Android app remembers its page by the address alone, so there it must stay the page's own.
  vi.stubGlobal('phone', {});
  expect([reachable(), linkTo('setup')]).toEqual([false, `${homepage}#/setup`]);
  for (const href of ['file:///home/me/diufang.html', 'content://media/external/downloads/42']) {
    lands(href);
    expect([reachable(), linkTo('setup')], href).toEqual([false, `${homepage}#/setup`]);
  }
});
