/** A Huffman code: how many codes there are of each length, and the symbols in the order of their codes. */
interface Code {
  count: Uint16Array;
  symbols: Uint16Array;
}

function codeOf(lengths: ArrayLike<number>): Code {
  const count = new Uint16Array(16);
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) count[lengths[s]]++;
  const next = new Uint16Array(16);
  for (let l = 1; l < 15; l++) next[l + 1] = next[l] + count[l];
  const symbols = new Uint16Array(lengths.length);
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) symbols[next[lengths[s]]++] = s;
  return { count, symbols };
}

const FIXED = [codeOf(Array.from({ length: 288 }, (_, s) => (s < 144 ? 8 : s < 256 ? 9 : s < 280 ? 7 : 8))), codeOf(new Uint8Array(30).fill(5))];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const LENGTH = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];

/** Unpacks a gzip file, for browsers without DecompressionStream: Safari before 16.4 and Firefox before 113. */
export function gunzip(z: Uint8Array): Uint8Array {
  const size = new DataView(z.buffer, z.byteOffset + z.length - 4).getUint32(0, true);
  const out = new Uint8Array(size);
  let at = 0;

  // The header: ten bytes, then whatever its flags announce.
  let pos = 10;
  const flags = z[3];
  if (flags & 4) pos += 2 + z[pos] + (z[pos + 1] << 8);
  for (const text of [8, 16]) if (flags & text) while (z[pos++]);
  if (flags & 2) pos += 2;

  let hold = 0;
  let held = 0;
  const bits = (n: number) => {
    for (; held < n; held += 8) {
      // Behind the packed data there are always eight more bytes, so a whole file never gets here.
      if (pos >= z.length) throw new Error('the file is cut short');
      hold |= z[pos++] << held;
    }
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    held -= n;
    return v;
  };
  const symbol = ({ count, symbols }: Code) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      if (code - first < count[l]) return symbols[index + code - first];
      index += count[l];
      first = (first + count[l]) << 1;
      code <<= 1;
    }
    throw new Error('not a gzip file');
  };
  const described = () => {
    const [literals, distances, given] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
    const short = new Uint8Array(19);
    for (let i = 0; i < given; i++) short[ORDER[i]] = bits(3);
    const code = codeOf(short);
    const lengths = new Uint8Array(literals + distances);
    for (let i = 0; i < lengths.length; ) {
      const s = symbol(code);
      if (s < 16) lengths[i++] = s;
      else {
        const same = s === 16 ? lengths[i - 1] : 0;
        const times = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
        lengths.fill(same, i, (i += times));
      }
    }
    return [codeOf(lengths.subarray(0, literals)), codeOf(lengths.subarray(literals))];
  };

  for (let last = 0; !last; ) {
    last = bits(1);
    const kind = bits(2);
    if (kind === 0) {
      hold = held = 0;
      const n = z[pos] | (z[pos + 1] << 8);
      out.set(z.subarray(pos + 4, pos + 4 + n), at);
      pos += 4 + n;
      at += n;
      continue;
    }
    const [literal, distance] = kind === 1 ? FIXED : described();
    for (let s = symbol(literal); s !== 256; s = symbol(literal)) {
      if (at > size) throw new Error('more in it than it says');
      if (s < 256) {
        out[at++] = s;
        continue;
      }
      const n = LENGTH[s - 257] + bits(LENGTH_BITS[s - 257]);
      const d = symbol(distance);
      const back = DISTANCE[d] + bits(Math.max(0, (d >> 1) - 1));
      for (let i = 0; i < n; i++, at++) out[at] = out[at - back];
    }
  }
  return out;
}
