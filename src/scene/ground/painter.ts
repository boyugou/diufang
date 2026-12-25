import * as THREE from 'three';
import type { Quality } from '../types';
import { BRICK } from './brick';
import { COMMON, LOOK, STROKES } from './common';
import { GRAIN, GRAIN_SIDE } from './grain';
import { KANG } from './kang';
import { LANTERN } from './lantern';
import { LOESS } from './loess';
import { RAIN } from './rain';
import { SHORE } from './shore';
import { SLATE } from './slate';
import { SNOW } from './snow';
import { WHEAT } from './wheat';

export const KINDS = { loess: LOESS, snow: SNOW, slate: SLATE, brick: BRICK, wheat: WHEAT, kang: KANG, shore: SHORE, rain: RAIN, lantern: LANTERN };
export type GroundKind = keyof typeof KINDS;

/** Half-side of the square round the board that is painted once, in full detail. */
export const NEAR = 9;
/** How far its middle lies in front of the board, for that is where the title is written. */
export const AHEAD = 1.4;
/** Side of the tile that covers everything beyond it. */
export const TILE = 12;

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** The most lines a board can have in one direction. */
const LINES = 15;

/** Everything people have drawn on the ground. */
export interface Marks {
  uGrid: { value: THREE.Vector2 };
  uPitch: { value: number };
  uThin: { value: number };
  uRows: { value: THREE.Vector4[] };
  uCols: { value: THREE.Vector4[] };
  uDias: { value: THREE.Vector4[] };
  uWipe: { value: THREE.Vector2 };
  uWords: { value: THREE.Texture };
  uWordsBox: { value: THREE.Vector4 };
  uWordsDown: { value: THREE.Vector2 };
  uWordsRun: { value: THREE.Vector2 };
}

/** Ground on which nothing has been drawn. */
export function blankMarks(): Marks {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const lines = (n: number) => ({ value: Array.from({ length: n }, () => new THREE.Vector4(0, 0, -99, 0)) });
  return {
    uGrid: { value: new THREE.Vector2() },
    uPitch: { value: 1 },
    uThin: { value: 1 },
    uRows: lines(LINES),
    uCols: lines(LINES),
    uDias: lines(2),
    uWipe: { value: new THREE.Vector2(-99, -99) },
    uWords: { value: blank },
    uWordsBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uWordsDown: { value: new THREE.Vector2(0, 1) },
    uWordsRun: { value: new THREE.Vector2() },
  };
}

/** Texels along one side of a piece: painting one is never felt, even on an old laptop. */
const PIECE = 512;
const TIERS: Record<Quality, { near: number; far: number; bend: number; grain: number }> = {
  high: { near: 4096, far: 2048, bend: 1024, grain: 1024 },
  mid: { near: 2048, far: 1024, bend: 1024, grain: 1024 },
  low: { near: 1536, far: 512, bend: 0, grain: 512 },
};
const ALL: Rect = { x0: -99, z0: -99, x1: 99, z1: 99 };

interface Job {
  on: THREE.WebGLRenderTarget;
  go(): void;
  /** the part of the ground round the board that looks different afterwards */
  seen?: Rect;
}

export const join = (a: Rect | null, b: Rect): Rect =>
  a ? { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) } : b;

/**
 * Paints the ground into textures: colour, roughness, slope, occlusion and the shadow it
 * casts on itself. What the bare ground looks like is worked out once and kept, so that a
 * line can be drawn into it on every frame at next to no cost. All of it is cut into
 * pieces, and whoever has time to spare can have them painted a few at a time.
 */
export class Painter {
  readonly near: THREE.WebGLRenderTarget;
  readonly far: THREE.WebGLRenderTarget;
  /** height, for bending the mesh */
  readonly bend: THREE.WebGLRenderTarget;
  readonly grain: THREE.WebGLRenderTarget;
  private clean: THREE.WebGLRenderTarget;
  private scratch: THREE.WebGLRenderTarget;
  private paint;
  private stage = new THREE.Scene();
  private eye = new THREE.Camera();
  private quad: THREE.Mesh;
  private programs = new Map<GroundKind, [THREE.ShaderMaterial, THREE.ShaderMaterial]>();
  private sieve: THREE.ShaderMaterial | null;
  private kind: GroundKind = 'loess';
  /** the ground itself has not been painted yet */
  private stale = true;
  private now: Job[] = [];
  private later: Job[] = [];

  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly quality: Quality,
    marks: Marks,
    /** for a machine that needs seconds for what is a moment's work elsewhere: a quarter of the texels */
    coarse = false,
  ) {
    const tier = { ...TIERS[quality] };
    if (coarse) for (const k of ['near', 'far', 'grain'] as const) tier[k] /= 2;
    const anisotropy = Math.min(quality === 'low' ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    const mips = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy } as const;
    const pair = (n: number, wrap: THREE.Wrapping) => {
      const t = new THREE.WebGLRenderTarget(n, n, { ...mips, count: 2, wrapS: wrap, wrapT: wrap });
      t.textures[0].colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.near = pair(tier.near, THREE.ClampToEdgeWrapping);
    this.far = pair(tier.far, THREE.RepeatWrapping);
    this.grain = new THREE.WebGLRenderTarget(tier.grain, tier.grain, { ...mips, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const exact = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.clean = new THREE.WebGLRenderTarget(tier.near, tier.near, exact);
    this.bend = new THREE.WebGLRenderTarget(tier.bend || 1, tier.bend || 1, { depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RedFormat });
    const pad = Math.ceil(0.5 * Math.max(tier.near / (2 * NEAR), tier.far / TILE)) + 4;
    this.scratch = new THREE.WebGLRenderTarget(PIECE + 2 * pad, PIECE + 2 * pad, exact);

    this.paint = {
      ...marks,
      uRect: { value: new THREE.Vector4() },
      uFine: { value: 1 },
      uReach: { value: 0.3 },
      uGrit: { value: 1 },
      uPeriod: { value: 0 },
      uKeep: { value: 0 },
      uClean: { value: this.clean.texture },
      uShape: { value: this.scratch.texture },
      uShift: { value: new THREE.Vector2() },
      uLight: { value: new THREE.Vector4(0, 1, 0, 0) },
    };

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
    this.sieve = this.material(COMMON + GRAIN);
  }

  private material(fragmentShader: string) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: this.paint,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
  }

  private program() {
    let p = this.programs.get(this.kind);
    if (!p) {
      const { shape, look } = KINDS[this.kind];
      this.programs.set(this.kind, (p = [this.material(COMMON + shape + STROKES), this.material(COMMON + shape + look + LOOK)]));
    }
    return p;
  }

  /** Starts building the programs for the current ground without waiting for them. */
  compile() {
    const s = new THREE.Scene();
    for (const m of [...this.program(), ...(this.sieve ? [this.sieve] : [])]) s.add(new THREE.Mesh(this.quad.geometry, m));
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.scratch);
    this.renderer.compile(s, this.eye);
    this.renderer.setRenderTarget(old);
  }

  private pass(m: THREE.Material, t: THREE.WebGLRenderTarget, x: number, y: number, w: number, h: number) {
    t.viewport.set(0, 0, t.width, t.height);
    t.scissor.set(x, y, w, h);
    t.scissorTest = true;
    this.quad.material = m;
    this.renderer.setRenderTarget(t);
    this.renderer.render(this.stage, this.eye);
  }

  /** Cuts the part of a target that shows `r` into pieces. `go` is told where each one begins, and the size of a texel. */
  private cut(on: THREE.WebGLRenderTarget, r: Rect, go: (x: number, y: number, w: number, h: number, texel: number) => void): Job[] {
    const [cx, cz, side] = on === this.far ? [0, 0, TILE] : [-NEAR, AHEAD - NEAR, 2 * NEAR];
    const n = on.width;
    const texel = side / n;
    const lo = (v: number) => Math.max(0, Math.floor(v / texel));
    const hi = (v: number) => Math.min(n, Math.ceil(v / texel));
    const [bx, by] = [hi(r.x1 - cx), hi(r.z1 - cz)];
    const jobs: Job[] = [];
    for (let y = lo(r.z0 - cz); y < by; y += PIECE) for (let x = lo(r.x0 - cx); x < bx; x += PIECE) {
      const [w, h] = [Math.min(PIECE, bx - x), Math.min(PIECE, by - y)];
      const seen = on === this.near ? { x0: cx + x * texel, z0: cz + y * texel, x1: cx + (x + w) * texel, z1: cz + (y + h) * texel } : undefined;
      jobs.push({ on, go: () => go(x, y, w, h, texel), seen });
    }
    return jobs;
  }

  /** The bare ground, kept for later. */
  private bare() {
    const u = this.paint;
    return this.cut(this.clean, ALL, (x, y, w, h, texel) => {
      u.uRect.value.set(-NEAR, AHEAD - NEAR, texel, 0);
      u.uKeep.value = 1;
      u.uClean.value = this.scratch.texture; // WebGL allows no pass that could read what it writes
      this.pass(this.program()[0], this.clean, x, y, w, h);
      u.uClean.value = this.clean.texture;
      u.uKeep.value = 0;
    });
  }

  /** The ground round the board with everything drawn on it, or the tile that lies beyond. */
  private show(on: THREE.WebGLRenderTarget, r: Rect) {
    const u = this.paint;
    return this.cut(on, r, (x, y, w, h, texel) => {
      const [shape, look] = this.program();
      const [cx, cz] = on === this.far ? [0, 0] : [-NEAR, AHEAD - NEAR];
      const pad = Math.ceil(Math.max(u.uReach.value, 0.21) / texel) + 3;
      u.uPeriod.value = on === this.far ? TILE : 0;
      u.uRect.value.set(cx + (x - pad) * texel, cz + (y - pad) * texel, texel, 0);
      u.uShift.value.set(x - pad, y - pad);
      this.pass(shape, this.scratch, 0, 0, w + 2 * pad, h + 2 * pad);
      u.uShift.value.set(pad - x, pad - y);
      this.pass(look, on, x, y, w, h);
      u.uPeriod.value = 0;
    });
  }

  private lift(r: Rect) {
    if (this.bend.width < 2) return [];
    return this.cut(this.bend, r, (x, y, w, h, texel) => {
      this.paint.uRect.value.set(-NEAR, AHEAD - NEAR, texel, 0);
      this.paint.uFine.value = 0;
      this.pass(this.program()[0], this.bend, x, y, w, h);
      this.paint.uFine.value = 1;
    });
  }

  private sift() {
    const { sieve, grain } = this;
    if (!sieve) return [];
    this.sieve = null;
    const go = () => {
      this.paint.uPeriod.value = GRAIN_SIDE;
      this.paint.uRect.value.set(0, 0, GRAIN_SIDE / grain.width, 0);
      this.pass(sieve, grain, 0, 0, grain.width, grain.width);
      this.paint.uPeriod.value = 0;
      sieve.dispose();
    };
    return [{ on: grain, go }];
  }

  /**
   * `light` is where the light is, or with w = 0 the direction towards it; `reach` is how far
   * shadows on the ground may fall, and `grit` how much of the finest grit stands up.
   */
  set(kind: GroundKind, light: THREE.Vector4, reach: number, grit: number) {
    this.stale ||= kind !== this.kind || grit !== this.paint.uGrit.value;
    this.kind = kind;
    this.paint.uGrit.value = grit;
    this.paint.uReach.value = Math.min(reach, 0.5);
    this.paint.uLight.value.copy(light);
    // The ground is the same and only the light has moved: nobody minds if its little shadows take a moment to follow.
    if (!this.stale) this.later = this.show(this.near, ALL);
  }

  /** Marks part of the ground as changed. */
  touch(r: Rect) {
    if (!this.stale) this.now.push(...this.show(this.near, r), ...this.lift(r));
  }

  /** The same ground in the same light, to be painted by another painter. */
  like(p: Painter) {
    const u = p.paint;
    this.set(p.kind, u.uLight.value, u.uReach.value, u.uGrit.value);
  }

  /** How many pieces have to be painted before the ground can be shown. */
  get left() {
    return this.stale ? Infinity : this.now.length;
  }

  /**
   * Paints what has changed, or only the first `most` pieces of it, and `spare` pieces of
   * what can wait. Returns the part of the ground round the board that looks different now.
   */
  flush(most = Infinity, spare = 3): Rect | null {
    if (this.stale) {
      this.now = [...this.sift(), ...this.bare(), ...this.show(this.near, ALL), ...this.lift(ALL), ...this.show(this.far, ALL)];
      this.later = [];
      this.stale = false;
    }
    const batch = [...this.now.splice(0, most), ...this.later.splice(0, spare)];
    if (!batch.length) return null;
    const r = this.renderer;
    const old = { t: r.getRenderTarget(), clear: r.autoClear };
    r.autoClear = false;
    let seen: Rect | null = null;
    batch.forEach(({ on, go, seen: here }, i) => {
      // three makes the smaller copies after every pass, but one time is enough
      const more = [...batch.slice(i + 1), ...this.now].some((j) => j.on === on);
      if (on !== this.clean && on !== this.bend) for (const m of on.textures) m.generateMipmaps = !more;
      go();
      if (here) seen = join(seen, here);
    });
    r.setRenderTarget(old.t);
    r.autoClear = old.clear;
    return seen;
  }

  dispose() {
    for (const t of [this.near, this.far, this.bend, this.scratch, this.grain, this.clean]) t.dispose();
    for (const p of this.programs.values()) p.forEach((m) => m.dispose());
    this.sieve?.dispose();
    this.quad.geometry.dispose();
  }
}
