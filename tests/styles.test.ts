import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAT, HALF, UPRIGHT } from '../src/ui/media';

const folder = new URL('../src/ui/', import.meta.url);
const sheets = readdirSync(folder).flatMap((f) => (f.endsWith('.css') ? [[f, readFileSync(new URL(f, folder), 'utf8')]] : []));
/** Every shape of window that a style sheet asks for, and the file it is in. */
const shapes = sheets.flatMap(([f, css]) => [...css.matchAll(/@media ([^{]+?) *\{/g)].map((m) => [f, m[1].split(/, */)] as const));

describe('the style sheets', () => {
  it('agree on which windows are upright: those as narrow as a phone always are', () => {
    const min = (q: string) => Number(/min-width: (\d+)px/.exec(q)?.[1] ?? 0);
    const max = (q: string) => Number(/max-width: (\d+)px/.exec(q)?.[1] ?? Infinity);
    const all = [...shapes, ...[UPRIGHT, FLAT, HALF].map((q) => ['media.ts', q.split(/, */)] as const)];
    expect(all.length).toBeGreaterThan(40);
    for (const [f, queries] of all)
      for (const q of queries) {
        if (q.includes('(min-aspect-ratio: 21/20)')) expect(min(q), `${f}: ${q}`).toBeGreaterThan(540);
        if (!q.includes('(max-aspect-ratio: 21/20)') || min(q) > 540) continue;
        const rest = q.replace(/ and |\(max-aspect-ratio: 21\/20\)/g, '');
        expect(queries.some((o) => !o.includes('aspect-ratio') && max(o) >= 540 && max(o) < Infinity && o.replace(/ and |\(max-width: \d+px\)/g, '') === rest), `${f}: ${q}`).toBe(true);
      }
  });

  it('ask whether a language has spaces between its words, and never for one language', () => {
    for (const [f, css] of sheets) expect(css.match(/\[data-lang\b/g) ?? [], f).toEqual([]);
  });

  it('are left as they are where a browser would darken the page by itself', () => {
    expect(readFileSync(new URL('../index.html', import.meta.url), 'utf8')).toContain('<meta name="color-scheme" content="only light" />');
  });

  it('use nothing that the oldest browsers do not know', () => {
    for (const [f, css] of sheets) expect(css.replace(/\/\*.*?\*\//gs, '').match(/:(has|is|where)\(|(^|[{;\s])(translate|scale|rotate):|overflow: *\w+ +\w+/g) ?? [], f).toEqual([]);
  });
});
