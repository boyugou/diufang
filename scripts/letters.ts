// Which characters a font of src/assets/fonts has: enough of WOFF2 to read its table of characters. And which ones a
// page may show although they stand in no text of ours.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

/** Tables whose name is a number there, as far as they matter. */
const [CMAP, GLYF, LOCA, NAMED] = [0, 10, 11, 63];

export function charactersOf(path: string): Set<number> {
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
  let [begin, cmap] = [0, 0];
  for (let i = file.readUInt16BE(12); i > 0; i--) {
    const flags = file[at++];
    const table = flags & 63;
    if (table === NAMED) at += 4;
    if (table === CMAP) cmap = begin;
    const plain = size();
    // Glyphs are packed in a way of their own unless this says 3, everything else only if it does not say 0.
    const packed = flags >> 6 !== (table === GLYF || table === LOCA ? 3 : 0);
    begin += packed ? size() : plain;
  }
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20))).subarray(cmap);

  const out = new Set<number>();
  for (let i = data.readUInt16BE(2) - 1; i >= 0; i--) {
    const sub = data.readUInt32BE(4 + i * 8 + 4);
    const format = data.readUInt16BE(sub);
    if (format === 12)
      for (let k = data.readUInt32BE(sub + 12) - 1; k >= 0; k--) {
        const [from, to] = [data.readUInt32BE(sub + 16 + k * 12), data.readUInt32BE(sub + 20 + k * 12)];
        for (let c = from; c <= to; c++) out.add(c);
      }
    if (format === 4) {
      const n = data.readUInt16BE(sub + 6) / 2;
      const field = (part: number, k: number) => sub + 14 + (part * n + k) * 2 + (part ? 2 : 0);
      for (let k = 0; k < n; k++) {
        const [to, from, shift, range] = [data.readUInt16BE(field(0, k)), data.readUInt16BE(field(1, k)), data.readUInt16BE(field(2, k)), data.readUInt16BE(field(3, k))];
        for (let c = from; c <= to && c < 0xffff; c++) {
          const glyph = range ? data.readUInt16BE(field(3, k) + range + (c - from) * 2) : 1;
          if (glyph && (range || (c + shift) & 0xffff)) out.add(c);
        }
      }
    }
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
