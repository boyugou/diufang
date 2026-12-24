import { beforeEach, expect, it, vi } from 'vitest';
import type { GameRecord } from '../src/game/store';
import { presetById } from '../src/engine/rules';

const shelf = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v), removeItem: (k: string) => void shelf.delete(k) });
vi.stubGlobal('window', globalThis);
vi.stubGlobal('addEventListener', () => {});
beforeEach(() => shelf.clear());

const told: { text: string; run?: () => void }[] = [];
/** Opens the game at an address, in Safari or from the home screen, and says how the visit begins. */
async function open(hash: string, { standalone, state = null }: { standalone?: boolean; state?: unknown } = {}) {
  const tab = { hash, state };
  vi.stubGlobal('navigator', { userAgent: 'iPhone', standalone });
  vi.stubGlobal('location', { protocol: 'https:', origin: 'https://example.org', pathname: '/play/', get hash() { return tab.hash; } });
  vi.stubGlobal('history', {
    get state() { return tab.state; },
    replaceState: (state: unknown, _: string, url: string) => void Object.assign(tab, { state, hash: url }),
    pushState: (state: unknown, _: string, url: string) => void Object.assign(tab, { state, hash: url }),
  });
  vi.resetModules();
  vi.doMock('../src/ui/toast', () => ({ toast: (text: string, a?: { run: () => void }) => void told.push({ text, run: a?.run }) }));
  const { arrive } = await import('../src/ui/arrive');
  const greet = arrive();
  told.length = 0;
  greet?.();
  const store = await import('../src/game/store');
  const { pack } = await import('../src/game/archive');
  return { tab, store, pack, told: told.map((t) => t.text), run: told[0]?.run, route: (await import('../src/ui/route')).route };
}

const { engine } = presetById('wufang')!;
const game = (id: string): GameRecord => ({ setup: { ruleId: 'wufang', rule: engine, seats: [{ kind: 'human' }, { kind: 'ai', level: 1 }], clock: null }, actions: [0, 6, 12, 18], left: [0, 0], hints: 0, undos: 0, id, date: 1, result: { winner: 0, how: 'resign' } });
const FROM = { records: [game('a'), game('b')], solved: { 'wufang-1': { tries: 1, at: 1 } } };
/** The address that Safari puts into the icon. */
async function icon() {
  for (const [k, v] of Object.entries(FROM)) shelf.set(`diufang.1.${k}`, JSON.stringify(v));
  const { pack, tab, route } = await open('#/moving/home', {});
  // In Safari itself nothing happens.
  expect(tab.hash).toBe('#/moving/home');
  expect(route.value).toEqual({ page: 'moving', id: 'home' });
  const code = await pack();
  shelf.clear();
  return `#/moving/${code}`;
}

it('brings along on the first start what was played in Safari, and only then', async () => {
  const address = await icon();
  const first = await open(address, { standalone: true });
  expect(first.store.records.value.map((r) => r.id)).toEqual(['a', 'b']);
  expect(first.told).toEqual(['先头的都跟过来了：2 盘棋，1 道残局']);
  // The address is short again, and the visit begins on the title page.
  expect(first.tab.hash).toBe('#/');
  expect(first.route.value.page).toBe('home');
  first.store.records.value = [game('c')];
  // The icon keeps its address.
  const second = await open(address, { standalone: true });
  expect(second.store.records.value.map((r) => r.id)).toEqual(['c']);
  expect(second.told).toEqual([]);
  expect(second.tab.hash).toBe('#/');
  // Another icon, made later, brings what is new.
  shelf.set('diufang.1.name', '"x"');
  const later = await open(`#/moving/${await second.pack()}`, { standalone: true });
  expect(later.told).toEqual([]);
  expect(later.store.records.value.map((r) => r.id)).toEqual(['c']);
});

it('takes nothing in that way in a browser, and none that is broken', async () => {
  const address = await icon();
  const tab = await open(address);
  expect(tab.route.value.page).toBe('moving');
  expect(tab.store.records.value).toEqual([]);
  const broken = await open(address.slice(0, -40), { standalone: true });
  expect(broken.store.records.value).toEqual([]);
  expect(broken.told).toEqual([expect.stringContaining('没跟过来')]);
  expect(broken.route.value.page).toBe('home');
  broken.run!();
  expect(broken.route.value).toEqual({ page: 'moving', id: undefined });
});

it('begins at the beginning, wherever the icon was made, but stays where a page was loaded again', async () => {
  expect((await open('#/rules/wufang', { standalone: true })).route.value).toEqual({ page: 'home', id: undefined });
  expect((await open('#/rules/wufang', { standalone: true, state: {} })).route.value).toEqual({ page: 'rules', id: 'wufang' });
  expect((await open('', { standalone: true })).told).toEqual([]);
});
