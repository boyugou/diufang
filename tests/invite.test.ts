import { signal } from '@preact/signals';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameRecord } from '../src/game/store';

const MODULES = ['../src/game/store', '../src/game/world', '../src/ui/toast'];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  MODULES.forEach((m) => vi.doUnmock(m));
});

/** The title page on some day, with what the player has done before. */
async function open(at: Date, o: { games?: number; scene?: string; season?: boolean; speaking?: boolean } = {}) {
  vi.setSystemTime(at);
  const told: { text: string; run: () => void }[] = [];
  const records = signal(Array.from({ length: o.games ?? 1 }, () => ({ foreign: false, result: { winner: 0, how: 'few' } }) as GameRecord));
  const settings = signal({ scene: o.scene ?? 'loess', season: !!o.season });
  vi.resetModules();
  vi.doMock('../src/game/store', () => ({ records, settings, change: (s: object) => (settings.value = { ...settings.value, ...s }), kept: (_: string, v: unknown) => signal(v) }));
  vi.doMock('../src/game/world', () => ({ follow() {} }));
  vi.doMock('../src/ui/toast', () => ({ speaking: () => !!o.speaking, toast: (text: string, a: { run: () => void }) => void told.push({ text, run: a.run }) }));
  return { ...(await import('../src/ui/invite')), told, settings };
}
const noon = (month: number) => new Date(2026, month - 1, 20, 12);

it('offers the place of the season once, after the first game', async () => {
  const { invite, told, settings } = await open(noon(12));
  invite();
  invite();
  expect(told.map((t) => t.text)).toEqual(['正是落雪的时节，咱也能在雪地里下。']);
  expect(settings.value.season).toBe(false);
  told[0].run();
  expect(settings.value.season).toBe(true);
});

it('knows every season, and the evening', async () => {
  const words = async (at: Date) => {
    const { invite, told } = await open(at);
    invite();
    return told[0]?.text ?? '';
  };
  expect(await words(noon(5))).toMatch('石桌');
  expect(await words(noon(1))).toMatch('炕');
  expect(await words(noon(4))).toMatch('河滩');
  expect(await words(noon(6))).toMatch('麦');
  expect(await words(noon(9))).toMatch('房檐');
  expect(await words(new Date(2027, 1, 10, 21))).toMatch('灯笼');
  expect(await words(noon(10))).toMatch('砖地');
  expect(await words(new Date(2026, 6, 20, 22))).toMatch('油灯');
  // In summer the field is where people sit anyway.
  expect(await words(noon(7))).toBe('');
});

it('leaves everybody alone who has not played yet, has chosen for themselves, or is reading something else', async () => {
  for (const o of [{ games: 0 }, { scene: 'brick' }, { season: true }, { speaking: true }]) {
    const { invite, told } = await open(noon(12), o);
    invite();
    expect(told).toEqual([]);
  }
});
