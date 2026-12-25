// Which characters a font of src/assets/fonts has, and what it does where they meet: enough of WOFF2 to read these
// tables. And which characters a page may show although they stand in no text of ours.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

/** Tables whose name is a number there, as far as they matter. */
const [CMAP, GLYF, LOCA, GPOS, GSUB, NAMED] = [0, 10, 11, 27, 28, 63];

/** Everything in the font from the beginning of one table on, or nothing if it does not have it. */
function from(path: string, wanted: number): Buffer | null {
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
  let [begin, there] = [0, -1];
  for (let i = file.readUInt16BE(12); i > 0; i--) {
    const flags = file[at++];
    const table = flags & 63;
    if (table === NAMED) at += 4;
    if (table === wanted) there = begin;
    const plain = size();
    // Glyphs are packed in a way of their own unless this says 3, everything else only if it does not say 0.
    const packed = flags >> 6 !== (table === GLYF || table === LOCA ? 3 : 0);
    begin += packed ? size() : plain;
  }
  return there < 0 ? null : brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20))).subarray(there);
}

export function charactersOf(path: string): Set<number> {
  const data = from(path, CMAP)!;
  const out = new Set<number>();
  for (let i = data.readUInt16BE(2) - 1; i >= 0; i--) {
    const sub = data.readUInt32BE(4 + i * 8 + 4);
    const format = data.readUInt16BE(sub);
    if (format === 12)
      for (let k = data.readUInt32BE(sub + 12) - 1; k >= 0; k--) {
        const [first, last] = [data.readUInt32BE(sub + 16 + k * 12), data.readUInt32BE(sub + 20 + k * 12)];
        for (let c = first; c <= last; c++) out.add(c);
      }
    if (format === 4) {
      const n = data.readUInt16BE(sub + 6) / 2;
      const field = (part: number, k: number) => sub + 14 + (part * n + k) * 2 + (part ? 2 : 0);
      for (let k = 0; k < n; k++) {
        const [last, first, shift, range] = [data.readUInt16BE(field(0, k)), data.readUInt16BE(field(1, k)), data.readUInt16BE(field(2, k)), data.readUInt16BE(field(3, k))];
        for (let c = first; c <= last && c < 0xffff; c++) {
          const glyph = range ? data.readUInt16BE(field(3, k) + range + (c - first) * 2) : 1;
          if (glyph && (range || (c + shift) & 0xffff)) out.add(c);
        }
      }
    }
  }
  return out;
}

/** What it does with letters that meet, by the names of OpenType: `fina` joins one to the letter before, `rphf` sets an r on top of the next, `mark` puts a vowel above a consonant. */
export function rulesOf(path: string): Set<string> {
  const out = new Set<string>();
  for (const data of [from(path, GSUB), from(path, GPOS)]) {
    if (!data) continue;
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
