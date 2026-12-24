import { signal } from '@preact/signals';
import { afterEach, expect, it, vi } from 'vitest';
import type { Route } from '../src/ui/route';

const AGENTS = {
  android: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.180 Mobile Safari/537.36 XWEB/1380347 MMWEBSDK/20250904 MicroMessenger/8.0.65.2942(0x28004151) WeChat/arm64 NetType/WIFI Language/zh_CN',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.66(0x18004231) NetType/WIFI Language/zh_CN',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) MicroMessenger/6.8.0(0x16080000) NetType/WIFI MacWechat/3.8.7(0x13080712) XWEB/1191',
  chrome: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
};
afterEach(() => ['../src/ui/route', '../src/ui/toast', '../src/wechat'].forEach((m) => vi.doUnmock(m)));

// ---- the size of text ----

/**
 * How large text comes out, by what the page asks for in percent and what the player has set in WeChat.
 * On Android the two are multiplied, on iPhones the page has the last word, and Chromium before 131 does
 * not listen to it.
 */
const ENGINES = {
  android: (asked: number | null, set: number) => ((asked ?? 100) / 100) * set,
  iphone: (asked: number | null, set: number) => (asked === null ? set : asked / 100),
  old: (_: number | null, set: number) => set,
};

/** Opens a page in WeChat and says how large its text is, and how large the style sheets take it to be. */
async function reading(engine: keyof typeof ENGINES, set: number, page: Route) {
  const element = () => {
    const asks = new Map<string, string>();
    const size = () => ENGINES[engine](asks.get('-webkit-text-size-adjust') ? parseFloat(asks.get('-webkit-text-size-adjust')!) : null, set);
    return { size, asks, dataset: {}, style: { setProperty: (k: string, v: string) => void asks.set(k, v) }, get offsetWidth() { return Math.round(100 * size()); } }; // prettier-ignore
  };
  const [html, app] = [element(), element()];
  vi.stubGlobal('navigator', { userAgent: AGENTS[engine === 'iphone' ? 'iphone' : 'android'] });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('ResizeObserver', class { observe() {} }); // prettier-ignore
  vi.stubGlobal('document', { documentElement: html, getElementById: () => app, createElement: element, body: { appendChild: (e: unknown) => e }, addEventListener() {} });
  vi.resetModules();
  const route = signal(page);
  vi.doMock('../src/ui/route', () => ({ route, fills: (r: Route) => r.page === 'game' }));
  const w = await import('../src/wechat');
  const told = () => [app.size(), Number(html.asks.get('--zoom'))];
  return { ...w, route, told };
}

it('follows the text size of WeChat where people read, and not on the board', async () => {
  for (const engine of ['android', 'iphone'] as const)
    for (const [set, wanted] of [[0.8, 1], [1, 1], [1.12, 1.12], [1.3, 1.3], [1.75, 1.3], [2, 1.3]]) {
      const { route, told } = await reading(engine, set, { page: 'rules' });
      // The style sheets make room for what there is, whichever way it came about.
      for (const size of told()) expect(size, `${engine} ${set}`).toBeCloseTo(wanted, 1);
      route.value = { page: 'game' };
      for (const size of told()) expect(size, `${engine} ${set}`).toBeCloseTo(1, 1);
      route.value = { page: 'settings' };
      expect(told()[0], `${engine} ${set}`).toBeCloseTo(wanted, 1);
    }
});

it('makes room for text it cannot hold back', async () => {
  for (const set of [1, 1.4, 2]) for (const page of ['rules', 'game'] as const) expect((await reading('old', set, { page })).told()).toEqual([set, set]);
});

it('tells WeChat on a phone from WeChat at a desk, and both from other browsers', async () => {
  const who = async (agent: keyof typeof AGENTS, held: boolean) => {
    await reading('android', 1, { page: 'home' });
    vi.stubGlobal('navigator', { userAgent: AGENTS[agent], share: () => {}, clipboard: { readText: () => {} } });
    vi.stubGlobal('matchMedia', () => ({ matches: held }));
    vi.resetModules();
    const { wechat, closes, fixed, canShare, canPaste, canFile } = await import('../src/wechat');
    return { wechat, closes, fixed, offers: [canShare(), canPaste(), canFile] };
  };
  const none = [false, false, false];
  expect(await who('android', true)).toEqual({ wechat: true, closes: true, fixed: false, offers: none });
  expect(await who('iphone', true)).toEqual({ wechat: true, closes: true, fixed: true, offers: none });
  expect(await who('mac', false)).toEqual({ wechat: true, closes: false, fixed: false, offers: none });
  expect(await who('chrome', true)).toEqual({ wechat: false, closes: false, fixed: false, offers: [true, true, true] });
});

// ---- copying ----

/** Copies `text` in a browser of a certain kind, and tells which ways were tried and what the player was told. */
async function copying({ wechat = false, clipboard, old = true }: { wechat?: boolean; clipboard?: 'works' | 'refuses'; old?: boolean }, ...what: [text: string, then?: string]) {
  const [ways, told]: [string[], string[]] = [[], []];
  const field = { selected: '', value: '', select() { this.selected = this.value; }, setSelectionRange(a: number, b: number) { this.selected = this.value.slice(a, b); }, remove() {} }; // prettier-ignore
  vi.stubGlobal('navigator', { clipboard: clipboard && { writeText: async (t: string) => { ways.push(`clipboard: ${t}`); if (clipboard === 'refuses') throw new Error('not allowed'); } } }); // prettier-ignore
  vi.stubGlobal('document', { createElement: () => field, body: { append() {} }, execCommand: () => (ways.push(`old way: ${field.selected}`), old) });
  vi.resetModules();
  vi.doMock('../src/wechat', () => ({ wechat }));
  vi.doMock('../src/ui/toast', () => ({ toast: (t: string) => void told.push(t), byHand: (t: string) => void told.push(`by hand: ${t}`) }));
  await (await import('../src/ui/copy')).copy(...what);
  return { ways, told };
}

it('copies, by the way that works', async () => {
  expect(await copying({ clipboard: 'works' }, '谱')).toEqual({ ways: ['clipboard: 谱'], told: ['拷好了，发给朋友就行'] });
  expect(await copying({ clipboard: 'refuses' }, '谱')).toEqual({ ways: ['clipboard: 谱', 'old way: 谱'], told: ['拷好了，发给朋友就行'] });
  // There is none without https.
  expect(await copying({}, '谱', '粘到别处')).toEqual({ ways: ['old way: 谱'], told: ['粘到别处'] });
});

it('does not believe the clipboard in WeChat', async () => {
  expect(await copying({ wechat: true, clipboard: 'works' }, '谱')).toEqual({ ways: ['old way: 谱'], told: ['拷好了，去聊天里粘贴就行'] });
});

it('never says that something was copied when it was not', async () => {
  for (const kind of [{ clipboard: 'refuses' }, { wechat: true, clipboard: 'works' }, {}] as const) expect((await copying({ ...kind, old: false }, '谱', '好了')).told).toEqual(['by hand: 谱']);
});
