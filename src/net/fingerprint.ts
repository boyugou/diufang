/** A 32-bit number that differs if two sequences differ (FNV-1a). It guards against accidents, not against forgery. */
export function fingerprint(bytes: Iterable<number>): number {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193);
  h ^= h >>> 15;
  return h >>> 0;
}
