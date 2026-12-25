// Which characters a font of src/assets/fonts has, how wide they are, and what it does where they meet: enough of WOFF2
// to read these tables. And which characters a page may show although they stand in no text of ours.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

/** Tables whose name is a number there, as far as they matter. */
const [CMAP, HEAD, HHEA, HMTX, GLYF, LOCA, GPOS, GSUB, NAMED] = [0, 1, 2, 3, 10, 11, 27, 28, 63];

/** Everything in the font from the beginning of a table on, for each of these that it has. */
function tables(path: string, wanted: number[]): Buffer[] {
  const file = readFileSync(path);
  let at = 48;
  const size = () => {
    for (let n = 0; ; ) {
      const byte = file[at++];
      n = n * 128 + (byte & 127);
      if (byte < 128) return n;
    }
  };
  // The tables lie one after the other in one packed stream.
  const from = new Map<number, number>();
  let begin = 0;
  for (let i = file.readUInt16BE(12); i > 0; i--) {
    const flags = file[at++];
    const table = flags & 63;
    if (table === NAMED) at += 4;
    from.set(table, begin);
    const plain = size();
    // Glyphs are packed in a way of their own unless this says 3, everything else only if it does not say 0.
    const packed = flags >> 6 !== (table === GLYF || table === LOCA ? 3 : 0);
    begin += packed ? size() : plain;
  }
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
  return wanted.filter((table) => from.has(table)).map((table) => data.subarray(from.get(table)));
}

/** The number of the glyph that stands for each character. */
function glyphs(cmap: Buffer): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = cmap.readUInt16BE(2) - 1; i >= 0; i--) {
    const sub = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(sub);
    if (format === 12)
      for (let k = cmap.readUInt32BE(sub + 12) - 1; k >= 0; k--) {
        const [from, to, first] = [0, 4, 8].map((x) => cmap.readUInt32BE(sub + 16 + k * 12 + x));
        for (let c = from; c <= to; c++) out.set(c, first + c - from);
      }
    if (format === 4) {
      const n = cmap.readUInt16BE(sub + 6) / 2;
      const field = (part: number, k: number) => sub + 14 + (part * n + k) * 2 + (part ? 2 : 0);
      for (let k = 0; k < n; k++) {
        const [to, from, shift, range] = [0, 1, 2, 3].map((part) => cmap.readUInt16BE(field(part, k)));
        for (let c = from; c <= to && c < 0xffff; c++) {
          const own = range ? cmap.readUInt16BE(field(3, k) + range + (c - from) * 2) : c;
          const glyph = own && (own + shift) & 0xffff;
          if (glyph) out.set(c, glyph);
        }
      }
    }
  }
  return out;
}

export const charactersOf = (path: string): Set<number> => new Set(glyphs(tables(path, [CMAP])[0]).keys());

/** How wide each character is, as a part of the size it is written in. */
export function widthsOf(path: string): Map<number, number> {
  const [cmap, head, hhea, hmtx] = tables(path, [CMAP, HEAD, HHEA, HMTX]);
  const [em, last] = [head.readUInt16BE(18), hhea.readUInt16BE(34) - 1];
  // The last width that is written down is that of all glyphs after it, too.
  return new Map([...glyphs(cmap)].map(([c, glyph]) => [c, hmtx.readUInt16BE(Math.min(glyph, last) * 4) / em]));
}

/** What it does with letters that meet, by the names of OpenType: `fina` joins one to the letter before, `rphf` sets an r on top of the next, `mark` puts a vowel above a consonant. */
export function rulesOf(path: string): Set<string> {
  const out = new Set<string>();
  for (const data of tables(path, [GSUB, GPOS])) {
    const list = data.readUInt16BE(6);
    for (let i = data.readUInt16BE(list) - 1; i >= 0; i--) out.add(data.toString('latin1', list + 2 + i * 6, list + 6 + i * 6));
  }
  return out;
}

/** What a browser writes by itself in a language, wherever the game asks for it: days, months, lists and shares. */
export function unwritten(tag: string): string {
  const day = (how: Intl.DateTimeFormatOptions, month: number, date: number) => new Intl.DateTimeFormat(tag, { ...how, timeZone: 'UTC' }).format(Date.UTC(2026, month, date));
  const to = (n: number) => Array.from({ length: n }, (_, i) => i);
  return [
    ...to(12).flatMap((m) => (['long', 'short'] as const).map((month) => day({ year: 'numeric', month, day: 'numeric' }, m, 1))),
    ...to(7).map((d) => day({ weekday: 'long' }, 0, d + 1)),
    ...(['conjunction', 'disjunction'] as const).flatMap((type) => [['1', '2'], ['1', '2', '3']].map((all) => new Intl.ListFormat(tag, { type }).format(all))),
    new Intl.NumberFormat(tag, { style: 'percent' }).format(0.5),
  ].join(' ');
}
