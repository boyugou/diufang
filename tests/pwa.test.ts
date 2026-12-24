import { signal } from '@preact/signals';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameRecord } from '../src/game/store';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const KIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const AGENTS = {
  iphone: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${KIT} Version/18.5 Mobile/15E148 Safari/604.1`,
  'chrome on an iphone': `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${KIT} CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1`,
  'duckduckgo on an iphone': `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${KIT} Version/18.5 Mobile/15E148 Safari/604.1 Ddg/18.5`,
  // An iPad says that it is a Mac.
  mac: `${MAC} ${KIT} Version/26.5 Safari/605.1.15`,
  'chrome on a mac': `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36`,
  'firefox on a mac': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0',
  'edge on windows': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0',
};
const MODULES = ['../src/game/store', '../src/game/world', '../src/ui/route', '../src/ui/toast', '../src/wechat'];
afterEach(() => MODULES.forEach((m) => vi.doUnmock(m)));

/** Opens the page in a browser, and tells what it knows about it, what it told the player and offered to do, and how often it asked the browser to keep the games. */
async function open(agent: keyof typeof AGENTS, o: { protocol?: string; fingers?: number; standalone?: boolean; apple?: boolean; wechat?: boolean; phone?: boolean } = {}) {
  const told: string[] = [];
  const offered: (() => void)[] = [];
  const went: string[][] = [];
  const persist = vi.fn(async () => true);
  const records = signal<GameRecord[]>([]);
  const settings = signal({ scene: 'loess', hints: true });
  const shown = signal(false);
  const element = { dataset: {}, setAttribute() {} };
  const edges: { top?: string; bottom?: string }[] = [];
  const createElement = () => ({ style: {}, remove: () => edges.pop() });
  const body = { appendChild: (e: ReturnType<typeof createElement>) => (edges.push(e.style), e) };
  vi.stubGlobal('navigator', { userAgent: AGENTS[agent], maxTouchPoints: o.fingers ?? 0, storage: { persist }, standalone: o.apple });
  vi.stubGlobal('location', { protocol: o.protocol ?? 'https:' });
  vi.stubGlobal('window', { addEventListener() {}, phone: o.phone ? {} : undefined });
  vi.stubGlobal('matchMedia', () => ({ matches: !!o.standalone }));
  vi.stubGlobal('document', { documentElement: element, querySelector: () => element, getElementById: () => null, createElement, body });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => f());
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.resetModules();
  vi.doMock('../src/game/store', () => ({ records, kept: (_: string, v: unknown) => signal(v), settings }));
  vi.doMock('../src/game/world', () => ({ match: signal(null), shown }));
  vi.doMock('../src/ui/route', () => ({ go: (...to: string[]) => void went.push(to) }));
  vi.doMock('../src/ui/toast', () => ({ toast: (t: string, a?: { run(): void }) => (told.push(t), a && offered.push(a.run)) }));
  vi.doMock('../src/wechat', () => ({ wechat: !!o.wechat }));
  return { ...(await import('../src/pwa')), records, settings, shown, told, offered, went, persist, edges };
}
const game = (over = true, foreign = false) => ({ foreign, result: { winner: 0, how: over ? 'few' : 'open' } }) as GameRecord;

it('knows where Safari forgets, and which menu leads out of it', async () => {
  const knows = async (...how: Parameters<typeof open>) => (({ byHand, forgetful }) => [byHand, forgetful])(await open(...how));
  expect(await knows('iphone', { fingers: 5 })).toEqual(['home', true]);
  expect(await knows('mac', { fingers: 5 })).toEqual(['home', true]);
  expect(await knows('mac')).toEqual(['dock', true]);
  for (const agent of ['chrome on an iphone', 'duckduckgo on an iphone'] as const) expect(await knows(agent, { fingers: 5 }), agent).toEqual(['home', false]);
  for (const agent of ['iphone', 'mac'] as const)
    for (const there of [{ standalone: true }, { apple: true }, { wechat: true }, { protocol: 'file:' }]) expect(await knows(agent, there), `${agent} ${JSON.stringify(there)}`).toEqual([null, false]);
  for (const agent of ['chrome on a mac', 'firefox on a mac', 'edge on windows'] as const) expect(await knows(agent), agent).toEqual([null, false]);
});

it('tells the way out once, after three games that were played to their end', async () => {
  const ways = [['iphone', 5, /Safari 会把棋清掉.*主屏幕.*跟着过去/, 'moving/home'], ['mac', 0, /Safari 会把棋清掉.*添加到程序坞/, ''], ['chrome on an iphone', 5, /^想常下.*添加到主屏幕/, '']] as const;
  for (const [agent, fingers, way, page] of ways) {
    const { offer, records, told, offered, went } = await open(agent, { fingers });
    records.value = [game(), game(), game(false), game(true, true)];
    offer();
    expect(told).toEqual([]);
    records.value = [game(), ...records.value];
    offer();
    offer();
    expect(told, agent).toHaveLength(1);
    expect(told[0]).toMatch(way);
    offered.forEach((run) => run());
    expect(went.map((to) => to.join('/')).join(), agent).toBe(page);
  }
});

it('asks the browser to hold on to the first game, but not where that would ask the player', async () => {
  const asks = async (...how: Parameters<typeof open>) => {
    const { offer, records, persist } = await open(...how);
    records.value = [game(false), game(true, true)];
    offer();
    expect(persist).not.toHaveBeenCalled();
    records.value = [game()];
    offer();
    offer();
    return persist.mock.calls.length;
  };
  for (const agent of ['iphone', 'mac', 'chrome on a mac', 'edge on windows'] as const) expect(await asks(agent), agent).toBe(1);
  expect(await asks('firefox on a mac')).toBe(0);
  expect(await asks('iphone', { wechat: true })).toBe(0);
  expect(await asks('chrome on a mac', { phone: true })).toBe(0);
});

it('shows iPhones the colour of a new place for a moment, and nobody else', async () => {
  for (const [agent, how, lines] of [['iphone', { apple: false }, ['top', 'bottom']], ['iphone', { apple: true }, ['top', 'bottom']], ['iphone', { apple: false, phone: true }, []], ['chrome on a mac', {}, []]] as const) {
    const { settings, shown, edges } = await open(agent, how);
    vi.useFakeTimers();
    const after = (change: () => void) => {
      change();
      vi.advanceTimersByTime(100);
      const there = edges.flatMap((e) => Object.keys(e));
      vi.advanceTimersByTime(1000);
      expect(edges, agent).toEqual([]);
      return there;
    };
    expect(after(() => void (settings.value = { ...settings.value, scene: 'lamp' })), agent).toEqual([]);
    expect(after(() => void (shown.value = true)), agent).toEqual(lines);
    expect(after(() => void (settings.value = { ...settings.value, hints: false })), agent).toEqual([]);
    expect(after(() => void (settings.value = { ...settings.value, scene: 'snow' })), agent).toEqual(lines);
    vi.useRealTimers();
  }
});
