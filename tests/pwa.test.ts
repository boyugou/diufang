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
const MODULES = ['../src/game/store', '../src/game/world', '../src/ui/toast', '../src/wechat'];
afterEach(() => MODULES.forEach((m) => vi.doUnmock(m)));

/** Opens the page in a browser, and tells what it knows about it, what it told the player and how often it asked the browser to keep the games. */
async function open(agent: keyof typeof AGENTS, o: { protocol?: string; fingers?: number; standalone?: boolean; wechat?: boolean; phone?: boolean } = {}) {
  const told: string[] = [];
  const persist = vi.fn(async () => true);
  const records = signal<GameRecord[]>([]);
  const element = { dataset: {}, setAttribute() {} };
  vi.stubGlobal('navigator', { userAgent: AGENTS[agent], maxTouchPoints: o.fingers ?? 0, storage: { persist } });
  vi.stubGlobal('location', { protocol: o.protocol ?? 'https:' });
  vi.stubGlobal('window', { addEventListener() {}, phone: o.phone ? {} : undefined });
  vi.stubGlobal('matchMedia', () => ({ matches: !!o.standalone }));
  vi.stubGlobal('document', { documentElement: element, querySelector: () => element });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.resetModules();
  vi.doMock('../src/game/store', () => ({ records, kept: (_: string, v: unknown) => signal(v), settings: signal({ scene: 'loess' }) }));
  vi.doMock('../src/game/world', () => ({ match: signal(null) }));
  vi.doMock('../src/ui/toast', () => ({ toast: (t: string) => void told.push(t) }));
  vi.doMock('../src/wechat', () => ({ wechat: !!o.wechat }));
  return { ...(await import('../src/pwa')), records, told, persist };
}
const game = (over = true, foreign = false) => ({ foreign, result: { winner: 0, how: over ? 'few' : 'open' } }) as GameRecord;

it('knows where Safari forgets, and which menu leads out of it', async () => {
  const knows = async (...how: Parameters<typeof open>) => (({ byHand, forgetful }) => [byHand, forgetful])(await open(...how));
  expect(await knows('iphone', { fingers: 5 })).toEqual(['home', true]);
  expect(await knows('mac', { fingers: 5 })).toEqual(['home', true]);
  expect(await knows('mac')).toEqual(['dock', true]);
  for (const agent of ['chrome on an iphone', 'duckduckgo on an iphone'] as const) expect(await knows(agent, { fingers: 5 }), agent).toEqual(['home', false]);
  for (const agent of ['iphone', 'mac'] as const)
    for (const there of [{ standalone: true }, { wechat: true }, { protocol: 'file:' }]) expect(await knows(agent, there), `${agent} ${JSON.stringify(there)}`).toEqual([null, false]);
  for (const agent of ['chrome on a mac', 'firefox on a mac', 'edge on windows'] as const) expect(await knows(agent), agent).toEqual([null, false]);
});

it('tells the way out once, after three games that were played to their end', async () => {
  const ways = [['iphone', 5, /Safari 会把棋清掉.*添加到主屏幕/], ['mac', 0, /Safari 会把棋清掉.*添加到程序坞/], ['chrome on an iphone', 5, /^想常下.*添加到主屏幕/]] as const;
  for (const [agent, fingers, way] of ways) {
    const { offer, records, told } = await open(agent, { fingers });
    records.value = [game(), game(), game(false), game(true, true)];
    offer();
    expect(told).toEqual([]);
    records.value = [game(), ...records.value];
    offer();
    offer();
    expect(told, agent).toHaveLength(1);
    expect(told[0]).toMatch(way);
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
