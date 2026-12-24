import * as THREE from 'three';
import { pitchOf } from '../layout';
import type { BoardSpec } from '../types';
import type { Marks, Rect } from './painter';
import type { Written } from './words';

export type OnStroke = (at: THREE.Vector3, start: boolean, seconds: number, wiping: boolean) => void;

/** One movement of the hand: a line drawn, or a palm sweeping something away. */
interface Stroke {
  /** decides how long it takes */
  length: number;
  /** the part of the whole time it takes, whatever its length */
  share?: number;
  at(k: number): THREE.Vector3;
  /** Goes k (0…1) of the way and says which part of the ground that changed. */
  go(k: number): Rect;
}

/** What a tip changes around it: the furrow, the earth thrown out of it, and their shade. */
const REACH = 0.8;
/** The tip of a line that has not been drawn. */
export const HIDDEN = -99;

const span = (a: THREE.Vector3, b: THREE.Vector3, r: number): Rect => ({
  x0: Math.min(a.x, b.x) - r,
  z0: Math.min(a.z, b.z) - r,
  x1: Math.max(a.x, b.x) + r,
  z1: Math.max(a.z, b.z) + r,
});

function moving(length: number, at: (k: number) => THREE.Vector3, set: (k: number) => void, reach = REACH): Stroke {
  let was = at(0);
  return {
    length,
    at,
    go(k) {
      set(k);
      const now = at(k);
      const r = span(was, now, reach);
      was = now;
      return r;
    },
  };
}

/** Gets the ground ready for a board, with nothing drawn on it yet. */
export function lay(b: BoardSpec | null, m: Marks) {
  m.uWipe.value.x = HIDDEN;
  m.uGrid.value.set(b?.cols ?? 0, b?.rows ?? 0);
  m.uPitch.value = b ? pitchOf(b) : 1;
  m.uThin.value = m.uPitch.value ** 0.25;
  for (const lines of [m.uRows, m.uCols, m.uDias]) for (const s of lines.value) s.set(0, 0, HIDDEN, 0);
}

/** The lines of a board: across, then towards the player, then the palace. */
export function boardStrokes(b: BoardSpec, m: Marks, take: number): Stroke[] {
  const { cols, rows, corners } = b;
  const pitch = pitchOf(b);
  const [cx, cz] = [(cols - 1) / 2, (rows - 1) / 2];
  const noise = (k: number) => Math.abs(Math.sin(k * 127.1 + take * 31.7) * 43758.5453) % 1;
  const line = (slot: THREE.Vector4, from: number, to: number, seed: number, place: (s: number) => [number, number]) => {
    const tip = (k: number) => from + (to - from) * k;
    const at = (k: number) => new THREE.Vector3(place(tip(k))[0] * pitch, 0, place(tip(k))[1] * pitch);
    return moving(to - from, at, (k) => slot.set(from, to, tip(k), seed + take * 5.3), Math.max(0.5, REACH * pitch));
  };
  /** a line goes a little past its last point, unless the point in the corner is missing */
  const ends = (i: number, n: number, last: number, seed: number) => {
    const cut = !corners && (i === 0 || i === n - 1);
    const over = (k: number) => (cut ? 0.02 : 0.05) + (cut ? 0.05 : 0.15) * noise(seed + k);
    return [(cut ? 1 : 0) - over(0.3), last - (cut ? 1 : 0) + over(0.7)];
  };
  const out: Stroke[] = [];
  for (let j = 0; j < rows; j++) {
    const [a, z] = ends(j, rows, cols - 1, j * 3.1);
    out.push(line(m.uRows.value[j], a, z, j * 1.7 + 3, (s) => [s - cx, j - cz]));
  }
  for (let i = 0; i < cols; i++) {
    const [a, z] = ends(i, cols, rows - 1, i * 2.7 + 50);
    out.push(line(m.uCols.value[i], a, z, i * 2.3 + 40, (s) => [i - cx, s - cz]));
  }
  // it lies round the point in the middle, which only an odd board has
  if (b.palace && cols % 2 && rows % 2) {
    const [r, k] = [Math.SQRT2, Math.SQRT1_2];
    out.push(line(m.uDias.value[0], -r - 0.07, r + 0.09, 71, (s) => [s * k, s * k]));
    out.push(line(m.uDias.value[1], -r - 0.1, r + 0.06, 83, (s) => [s * k, -s * k]));
  }
  return out;
}

export function wordStrokes(w: Written, m: Marks): Stroke[] {
  const box = m.uWordsBox.value.clone();
  const down = m.uWordsDown.value.clone();
  const unit = 2 * box.w;
  return w.strokes.map(({ path, begin, length }) => {
    const at = (k: number) => {
      let s = k * length;
      for (let i = 0; ; i++) {
        const [a, b] = [path[i], path[i + 1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (s > len && i + 2 < path.length) {
          s -= len;
          continue;
        }
        const t = Math.min(1, s / len);
        const [u, v] = [(a[0] + (b[0] - a[0]) * t) * unit - box.z, (a[1] + (b[1] - a[1]) * t) * unit - box.w];
        return new THREE.Vector3(box.x + u * down.y + v * down.x, 0, box.y - u * down.x + v * down.y);
      }
    };
    // The cut opens a little behind the tip, so go on until it is as deep as it gets.
    return moving(length * unit, at, (k) => (m.uWordsRun.value.x = begin + k * (length + 0.17)), REACH + 0.17 * unit);
  });
}

/** A palm that sweeps back and forth across `r` from left to right. `then` clears away what was wiped. */
export function wipe(r: Rect, slot: 'x' | 'y', m: Marks, then: () => void): Stroke {
  const at = (k: number) => new THREE.Vector3(r.x0 + (r.x1 - r.x0) * k, 0, (r.z0 + r.z1) / 2 + Math.sin(k * 11) * (r.z1 - r.z0) * 0.32);
  let was = r.x0 - 1;
  return {
    length: 9,
    share: 0.3,
    at,
    go(k) {
      const x = r.x0 - 0.8 + (r.x1 - r.x0 + 1.6) * k;
      m.uWipe.value[slot] = x;
      const changed = { ...r, x0: was - 1, x1: x + 1 };
      was = x;
      if (k === 1) then();
      return changed;
    },
  };
}

/** Carries out strokes one after another over a given time. */
export class Drawing {
  readonly done: Promise<void>;
  private finished!: () => void;
  private steps: { s: Stroke; from: number; seconds: number; state: 0 | 1 | 2 }[] = [];
  private t = 0;

  constructor(
    strokes: Stroke[],
    seconds: number,
    private onStroke?: OnStroke,
  ) {
    this.done = new Promise((r) => (this.finished = r));
    // A fifth of the time goes into lifting the stick and setting it down again.
    const gap = strokes.length > 1 ? (0.2 * seconds) / (strokes.length - 1) : 0;
    const weight = strokes.map((s) => (s.share ? 0 : s.length ** 0.65));
    const all = weight.reduce((a, b) => a + b, 0);
    const fixed = all ? strokes.reduce((a, s) => a + (s.share ?? 0), 0) * seconds : 0;
    const drawn = seconds - gap * (strokes.length - 1) - fixed;
    let from = 0;
    strokes.forEach((s, i) => {
      const time = !all ? drawn / strokes.length : s.share ? s.share * seconds : (drawn * weight[i]) / all;
      this.steps.push({ s, from, seconds: time, state: 0 });
      from += time + gap;
    });
  }

  /** Returns true once the last stroke is done. */
  update(dt: number, touch: (r: Rect) => void): boolean {
    this.t += dt;
    for (const p of this.steps) {
      if (p.state === 2 || this.t < p.from) continue;
      const k = p.seconds > 0 ? Math.min(1, (this.t - p.from) / p.seconds) : 1;
      if (p.state === 0) this.onStroke?.(p.s.at(0), true, p.seconds, !!p.s.share);
      p.state = k < 1 ? 1 : 2;
      // quick off the mark, slower towards the end
      const e = k * (1.45 - 0.45 * k);
      touch(p.s.go(e));
      this.onStroke?.(p.s.at(e), false, p.seconds, !!p.s.share);
    }
    if (this.steps.some((p) => p.state < 2)) return false;
    this.stop();
    return true;
  }

  /** Leaves everything as it is and lets whoever is waiting go on. */
  stop() {
    this.finished();
  }
}
