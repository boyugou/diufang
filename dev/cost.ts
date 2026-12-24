// What a picture costs, in terms that can be carried over to a slower machine: counts taken
// from WebGL itself, time on the main thread, and time on the graphics chip per pixel.
import type * as THREE from 'three';

type Gl = WebGL2RenderingContext;

export interface Tally {
  passes: number;
  draws: number;
  triangles: number;
}

const BYTES: Record<number, number> = {
  0x8058: 4, // RGBA8
  0x8c43: 4, // SRGB8_ALPHA8
  0x881a: 8, // RGBA16F
  0x8814: 16, // RGBA32F
  0x822d: 2, // R16F
  0x8229: 1, // R8
  0x822b: 2, // RG8
  0x81a5: 2, // DEPTH_COMPONENT16
  0x81a6: 4, // DEPTH_COMPONENT24
  0x88f0: 4, // DEPTH24_STENCIL8
  0x8cac: 4, // DEPTH_COMPONENT32F
  0x1908: 4, // RGBA
};

/** Watches a context from the moment it is made. Has to wrap it before three sees it. */
export class Meter {
  tally: Tally = { passes: 0, draws: 0, triangles: 0 };
  private sizes = new Map<object, number>();
  private bound = new Map<number, object | null>();

  constructor(readonly gl: Gl) {
    const g = gl as unknown as Record<string, (...a: never[]) => unknown>;
    const after = (name: string, f: (...a: never[]) => void) => {
      const old = g[name].bind(gl);
      g[name] = (...a: never[]) => {
        const r = old(...a);
        f(...a);
        return r;
      };
    };
    const put = (target: number, format: number, w: number, h: number, share: number) => {
      const on = this.bound.get(target >= 0x8515 && target <= 0x851a ? 0x8513 : target);
      if (on) this.sizes.set(on, w * h * (BYTES[format] ?? 4) * share);
    };
    after('bindTexture', (target: number, t: object | null) => this.bound.set(target, t));
    after('bindRenderbuffer', (target: number, t: object | null) => this.bound.set(target, t));
    after('texStorage2D', (target: number, levels: number, format: number, w: number, h: number) => put(target, format, w, h, (levels > 1 ? 4 / 3 : 1) * (target === 0x8513 ? 6 : 1)));
    after('texImage2D', (target: number, level: number, format: number, w: unknown, h: unknown) => {
      if (level === 0 && typeof w === 'number' && typeof h === 'number') put(target, format, w, h, 1);
    });
    after('renderbufferStorage', (target: number, format: number, w: number, h: number) => put(target, format, w, h, 1));
    after('renderbufferStorageMultisample', (target: number, n: number, format: number, w: number, h: number) => put(target, format, w, h, n));
    after('deleteTexture', (t: object | null) => t && this.sizes.delete(t));
    after('deleteRenderbuffer', (t: object | null) => t && this.sizes.delete(t));
    after('bindFramebuffer', () => this.tally.passes++);
    const drawn = (mode: number, count: number, copies: number) => {
      this.tally.draws++;
      if (mode === gl.TRIANGLES) this.tally.triangles += (count / 3) * copies;
    };
    after('drawArrays', (mode: number, _first: number, count: number) => drawn(mode, count, 1));
    after('drawElements', (mode: number, count: number) => drawn(mode, count, 1));
    after('drawArraysInstanced', (mode: number, _first: number, count: number, copies: number) => drawn(mode, count, copies));
    after('drawElementsInstanced', (mode: number, count: number, _type: number, _at: number, copies: number) => drawn(mode, count, copies));
  }

  /** Megabytes in textures and render targets, without the canvas itself. */
  get memory() {
    let sum = 0;
    for (const b of this.sizes.values()) sum += b;
    return sum / 2 ** 20;
  }

  /** What `f` makes the GPU do. */
  count(f: () => void): Tally {
    this.tally = { passes: 0, draws: 0, triangles: 0 };
    f();
    return this.tally;
  }

  /** Waits for everything that has been asked for. */
  private finish() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Milliseconds that one call of `f` keeps the main thread busy, while the graphics chip has nothing else to do. */
  cpu(f: (i: number) => void, rounds = 40): number {
    const all: number[] = [];
    for (let i = 0; i < rounds; i++) {
      this.finish();
      const t = performance.now();
      f(i);
      all.push(performance.now() - t);
    }
    return all.sort((a, b) => a - b)[rounds >> 2];
  }

  /**
   * Milliseconds for one call of `f`, measured over many of them back to back, so that the
   * graphics chip runs at full speed. The flush keeps it from skipping work that is painted over.
   */
  async time(f: (i: number) => void, least = 250): Promise<number> {
    let best = Infinity;
    for (let n = 8, round = 0; round < 5; ) {
      this.finish();
      const t = performance.now();
      for (let i = 0; i < n; i++) {
        f(i);
        this.gl.flush();
      }
      this.finish();
      const took = performance.now() - t;
      if (took < least) {
        n = Math.ceil(n * Math.min(8, (1.2 * least) / took));
        continue;
      }
      best = Math.min(best, took / n);
      round++;
      await new Promise((r) => setTimeout(r, 20));
    }
    return best;
  }
}

/**
 * What `f` costs: ms on the main thread, and ms per million pixels on the graphics chip. The
 * latter comes from a picture so large that everything waits for the chip, and includes what
 * does not depend on the size, so it is rather too high than too low.
 */
export async function price(m: Meter, renderer: THREE.WebGLRenderer, f: (i: number) => void) {
  const { width, height } = renderer.domElement;
  const [w, h] = [5464, 3072];
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  f(0);
  const pixels = ((await m.time(f)) * 1e6) / (w * h);
  renderer.setSize(width, height, false);
  f(0);
  return { cpu: m.cpu(f), pixels };
}
