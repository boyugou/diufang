import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CALLED, DIG, EVENING, LEAD, MISSING, NAMES, SOURCES, VOICES } from '../src/content/tradition';
import { Engine, Phase } from '../src/engine/engine';
import { unpack } from '../src/game/notation';
import type { Text } from '../src/i18n';
import { NAMED, STONES } from '../site/map';
import { RECORDS } from '../site/research';

// It moves the stones of the one stage there is, which this test does without.
vi.mock('../src/game/world', () => ({}));
const { SIGHTS, USUAL } = await import('../src/game/past');

const engine = new Engine(new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url))));
const traces = [...DIG.layers, ...DIG.legends];
const quotes = [...VOICES.flatMap((v) => v.quotes), EVENING];
const texts: Text[] = [LEAD, DIG.lead, DIG.then, DIG.rest, DIG.end, ...traces.flatMap((t) => [t.when, t.where, t.text, t.from]), ...quotes.flatMap((q) => [q.text, q.from]), ...MISSING.flatMap((m) => [m.what, m.text])];
const links = (s: string) => [...s.matchAll(/\]\(@(\w+)\)/g)].map((m) => m[1]);

describe('the history of the game', () => {
  it('leads to the same sources in both languages, by the addresses in docs/rules-research.md', () => {
    for (const t of texts) expect(links(t.en).sort(), t.zh).toEqual(links(t.zh).sort());
    const used = new Set(texts.flatMap((t) => links(t.zh)));
    expect(Object.keys(SOURCES).sort()).toEqual([...used].sort());
    for (const [name, url] of Object.entries(SOURCES)) expect(url, name).toBe(RECORDS[name]);
    for (const t of texts) for (const s of [t.zh, t.en]) expect(s.replace(/\[[^\]]+\]\(@\w+\)/g, ''), s).not.toMatch(/[[\]@]/);
  });

  it('says of every record where it is from', () => {
    for (const { from, text } of [...traces, ...quotes]) expect(links(from.zh).length, text.zh).toBe(1);
  });

  it('goes back in time', () => {
    const years = DIG.layers.map((l) => +/\d{4}/.exec(l.when.zh)![0]);
    expect(years).toEqual([...years].sort((a, b) => b - a));
  });

  it('has every name once in each part of the country, and once on the front page of the website', () => {
    for (const names of [...CALLED.lands.map((l) => l.names), NAMES]) {
      expect(new Set(names.map((n) => n.name)).size).toBe(names.length);
      for (const { where } of names) expect(where.en.split(', '), where.zh).toHaveLength(where.zh.split('、').length);
    }
    for (const { name, sound } of CALLED.lands.flatMap((l) => l.names)) expect(NAMES.find((n) => n.name === name)!.sound, name).toBe(sound);
  });

  it('has a stone on the map of the website for every place in Shaanxi, and counts as the sentence above it does', () => {
    const lands = CALLED.lands.slice(0, 3).map(({ names }, land) => ({ names, places: [...new Set(names.flatMap(({ where }) => where.zh.split('、')))], stones: STONES.filter((s) => s.land === land) }));
    for (const { places, stones } of lands) {
      const known = stones.filter((s) => s.known).map((s) => s.place);
      // Two cities are several stones.
      const cities = places.filter((p) => !known.includes(p));
      expect(cities.filter((p) => !['宝鸡', '咸阳'].includes(p))).toEqual([]);
      if (!cities.length) expect([...known].sort()).toEqual([...places].sort());
    }
    const [plain, , south] = lands;
    expect(CALLED.reach.en).toContain(`Of the ${plain.stones.length} counties and districts of Guanzhong, ${plain.stones.filter((s) => s.known).length} have`);
    expect([south.places.length, south.names.length, CALLED.reach.en]).toEqual([10, 7, expect.stringContaining('ten places have seven names')]);
    for (const [name, place] of NAMED) expect(lands[STONES.find((s) => s.place === place)!.land].names.find((n) => n.name === name)?.where.zh.split('、'), name).toContain(place);
    STONES.forEach((a, i) => STONES.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.place} ${b.place}`).toBeGreaterThan(0.36)));
  });

  it('shows on the ground what the record says', () => {
    const known = [...DIG.layers, ...MISSING, { id: 'legends' }].map((x) => x.id);
    for (const id of Object.keys(SIGHTS)) expect(known).toContain(id);
    for (const { id } of DIG.layers) expect(SIGHTS[id], id).toBeDefined();
    const laid = Object.fromEntries(Object.entries(SIGHTS).flatMap(([id, { game }]) => (game ? [[id, unpack(engine, game)]] : [])));
    for (const [id, g] of Object.entries({ ...laid, usual: unpack(engine, USUAL.game!) })) {
      engine.setRule(g.setup.rule);
      for (const a of g.actions) engine.apply(a);
      expect(engine.view().phase, id).not.toBe(Phase.Over);
      expect(Math.min(...engine.view().stones), id).toBeGreaterThan(6);
    }
    expect(laid.dabancheng.setup.rule).toMatchObject({ cols: 7, rows: 7, palace: 1 });
    expect(laid.ningxia.setup.ruleId).toBe('ningxia');
    expect(laid.weifang.setup.ruleId).toBe('weifang');
    expect(SIGHTS.longmen.lines).toBe(11);
    expect(SIGHTS.fifteen.lines).toBe(15);
  });
});
