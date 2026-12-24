export type Rng = () => number;

/** Repeatable random numbers in 0…1 (mulberry32). */
export function random(seed: number): Rng {
  let s = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (r: Rng, a: number, b: number) => a + (b - a) * r();
