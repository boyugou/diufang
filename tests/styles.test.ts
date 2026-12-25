import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAT, HALF, UPRIGHT } from '../src/ui/media';

const folder = new URL('../src/ui/', import.meta.url);
const sheets = readdirSync(folder).flatMap((f) => (f.endsWith('.css') ? [[f, readFileSync(new URL(f, folder), 'utf8')]] : []));
/** Every shape of window that a style sheet asks for, and the file it is in. */
const shapes = sheets.flatMap(([f, css]) => [...css.matchAll(/@media ([^{]+?) *\{/g)].map((m) => [f, m[1].split(/, */)] as const));

interface Rule {
  file: string;
  /** the shape of window it is for */
  at: string;
  selectors: string[];
  body: [property: string, value: string][];
}
/** Every rule there is, but for those that say how something moves and which fonts there are. */
function rulesOf(file: string, css: string, at = ''): Rule[] {
  const out: Rule[] = [];
  for (let i = 0, open: number; (open = css.indexOf('{', i)) >= 0; ) {
    const head = css.slice(i, open).trim();
    let shut = open + 1;
    for (let deep = 1; deep; shut++) deep += css[shut] === '{' ? 1 : css[shut] === '}' ? -1 : 0;
    const inside = css.slice(open + 1, shut - 1);
    if (/^@(media|supports)/.test(head)) out.push(...rulesOf(file, inside, `${at}${head} `));
    else if (!head.startsWith('@')) {
      const body = inside.split(';').flatMap((d): [string, string][] => (d.includes(':') ? [[d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]] : []));
      out.push({ file, at, selectors: head.split(/,(?![^(]*\))/).map((x) => x.trim()), body });
    }
    i = shut;
  }
  return out;
}
const rules = sheets.flatMap(([f, css]) => rulesOf(f, css.replace(/\/\*.*?\*\//gs, '')));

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

  it('leave room between two lines for letters with marks above and below them', () => {
    /** Figures, Latin or Chinese letters alone, and the names of the languages, which are the same in every one. */
    const ALIKE = /\.(kinds b|way li::before|days \.cell|tally small|size b|shaft h3 b|count b|clock|stele h1|tag-button|speech \.cell)$/;
    const close = rules.flatMap((r) => r.body.flatMap(([name, value]) => ({ 'line-height': /^([\d.]+)$/, font: /\/([\d.]+) / }[name]?.exec(value)?.slice(1) ?? []).filter((n) => +n < 1.5).map(() => r)));
    expect(close.filter((r) => !r.selectors.every((x) => ALIKE.test(x) || x.includes("[data-words='dense']"))).map((r) => `${r.file}: ${r.selectors.join(', ')}`), 'ask for --lines: see ui.css').toEqual([]);
  });

  describe('are for those, too, who read from right to left', () => {
    const TURNED = "[dir='rtl'] ";
    const where = (r: Rule) => `${r.file}: ${r.at}${r.selectors.join(', ')}`;
    /** What never stands in a page from right to left: words without spaces, and what the rules for that page themselves say. */
    const own = (r: Rule) => r.selectors.every((x) => x.startsWith(TURNED) || x.includes("[data-words='dense']"));
    /** Time and the two sides of a board, which run from left to right everywhere, a board that is changed, and what lies in the middle or all over something. */
    const STAYS = /\.(thread|strand|pull|spans|here|lattice|sheet)\b|^\.(below \.icon|picture svg \+ svg|days svg|past \.ride::before)$/;
    const stays = (r: Rule) => r.selectors.every((x) => STAYS.test(x) || x.startsWith(TURNED));
    /** What there is on the left, as it has to be on the right. */
    const turn = (value: string) => value.replace(/--(safe|in)-([lr])\b/g, (_, what, side) => `--${what}-${side === 'l' ? 'r' : 'l'}`);
    /** Top, right, bottom and left of a short form. */
    const four = (value: string) => {
      let deep = 0;
      const v = [...value].reduce((all, c) => ((deep += c === '(' ? 1 : c === ')' ? -1 : 0), c === ' ' && !deep ? [...all, ''] : [...all.slice(0, -1), all[all.length - 1] + c]), ['']);
      return [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
    };

    it('and say where a line begins and ends, not left and right', () => {
      const wrong = rules.filter((r) => {
        if (own(r) || stays(r)) return false;
        const said = new Map(r.body);
        return r.body.some(([name, value]) => {
          const [, box, side, more = ''] = /^(margin|padding|border)-(left|right)(-\w+)?$/.exec(name) ?? [];
          if (side) return said.get(`${box}-${side === 'left' ? 'right' : 'left'}${more}`) !== value;
          if (/^(margin|padding|border-width)$/.test(name)) return four(value)[1] !== turn(four(value)[3]);
          return name === 'text-align' && /left|right/.test(value);
        });
      });
      expect(wrong.map(where)).toEqual([]);
    });

    it('in words that Chromium 86 knows, and after what they are an exception from', () => {
      const names = rules.flatMap((r) => r.body.map(([name]) => `${name}, ${where(r)}`));
      expect(names.filter((n) => /-(inline|block)/.test(n) && !/^(margin|padding|border)-inline-(start|end)/.test(n))).toEqual([]);
      const late = rules.filter(({ body }) => body.some(([name], i) => /-inline-/.test(name) && body.slice(i + 1).some(([n]) => n === name.split('-')[0] || new RegExp(`^${name.split('-')[0]}-(left|right|width)`).test(n))));
      expect(late.map(where)).toEqual([]);
    });

    it('or say left and right twice, which that browser has no other word for', () => {
      const sides = (r: Rule) => {
        const { left = 'auto', right = 'auto', inset } = Object.fromEntries(r.body);
        return inset ? { left: four(inset)[3], right: four(inset)[1] } : { left, right };
      };
      const wrong = rules.filter((r) => {
        const { left, right } = sides(r);
        if (own(r) || stays(r) || turn(left) === right) return false;
        const other = rules.find((o) => o.file === r.file && o.at === r.at && o.selectors.join() === r.selectors.filter((x) => !x.startsWith(TURNED)).map((x) => TURNED + x).join());
        // Both, or else the one of the first rule goes on holding.
        const again = Object.fromEntries(other?.body ?? []);
        return again.left !== turn(right) || again.right !== turn(left);
      });
      expect(wrong.map(where)).toEqual([]);
    });
  });
});
