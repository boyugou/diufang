import * as THREE from 'three';
import type { Clear } from '../types';
import { ORDER, type Kit, type Rand } from './kit';
import { outline, type Sight } from './sight';

export interface Spot {
  x: number;
  z: number;
}
/** A spot, and the size of what lies there: 0 while words are written on that piece of ground. */
export interface Place extends Spot {
  size: number;
}
/** Centre, half width and half height, and the direction from which they can be read, as the azimuth of a camera. */
interface Words extends Spot {
  w: number;
  h: number;
  turn: number;
}

/**
 * Everything is laid out for a board of 7 by 7, lying on a desktop or standing on a phone. For a
 * board of another size it only moves in or out, so that every leaf stays the same leaf.
 */
const PLAN = { wide: { x: 6.9, z: 3.85 }, tall: { x: 3.85, z: 5.5 } };
/** How far something at `v` moves when the edge of the playing area goes from `a` to `b`. */
const shift = (v: number, a: number, b: number) => Math.sign(v) * (b - a) * Math.min(1, Math.abs(v) / a);

const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
/** Smooth random field, 0…1, about one bump per unit. */
export function field(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = THREE.MathUtils.smoothstep(x - i, 0, 1);
  const v = THREE.MathUtils.smoothstep(y - j, 0, 1);
  const a = THREE.MathUtils.lerp(hash(i, j), hash(i + 1, j), u);
  const b = THREE.MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), u);
  return THREE.MathUtils.lerp(a, b, v);
}

const MAX_CONTACTS = 420;
/** If the edge of the window or a bar leaves less than this of something large, it looks like a mistake in the picture. */
const ENOUGH = 0.45;

/**
 * Where things may lie: outside the playing area and not inside one another. It also darkens
 * the ground where they touch it, which the shadow map is too coarse to do.
 */
export class Layout {
  /** The playing area of the plan. All places are worked out from it, and `at` tells where they are on the ground. */
  clear: Clear = { x: 0, z: 0 };
  words: Words | null = null;
  /** What shows of the ground, once that is known. */
  sight: Sight | null = null;
  private real: Clear = this.clear;
  /** Where the table ends, if everything lies on one. */
  private edge: Clear | null = null;
  readonly contacts: THREE.InstancedMesh;
  private taken: { x: number; z: number; r: number }[] = [];
  private outlines = new Map<THREE.Object3D, THREE.Vector3[]>();
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(
    kit: Kit,
    private table?: (c: Clear) => Clear,
  ) {
    const plane = kit.keep(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
    const mat = kit.keep(
      new THREE.ShaderMaterial({
        // The ground is not quite flat: win the depth test against its bumps, but not against what lies on it.
        vertexShader: /* glsl */ `varying vec2 vP; varying vec3 vK;
          void main(){
            vP = position.xz; vK = instanceColor;
            vec4 at = modelViewMatrix*instanceMatrix*vec4(position, 1.);
            vec4 nearer = projectionMatrix*vec4(at.xyz - normalize(at.xyz)*vK.b, 1.);
            gl_Position = projectionMatrix*at; gl_Position.z = nearer.z/nearer.w*gl_Position.w;
          }`,
        fragmentShader: /* glsl */ `varying vec2 vP; varying vec3 vK;
          void main(){ float a = 1.-smoothstep(vK.g, 1., length(vP)); gl_FragColor = vec4(vec3(1.-vK.r*a*a), 1.); }`,
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcColorFactor,
        depthWrite: false,
      }),
    );
    this.contacts = new THREE.InstancedMesh(plane, mat, MAX_CONTACTS);
    this.contacts.setColorAt(0, this.c.set(0));
    this.contacts.frustumCulled = false;
    this.contacts.renderOrder = ORDER.contact;
    kit.keep(this.contacts);
  }

  /** Says whether the window was turned, and everything has to be laid out anew. */
  begin(c: Clear): boolean {
    const plan = c.z > c.x ? PLAN.tall : PLAN.wide;
    const turned = plan !== this.clear;
    this.clear = plan;
    this.real = c;
    this.edge = this.table?.(plan) ?? null;
    this.taken.length = 0;
    this.contacts.count = 0;
    return turned;
  }
  end() {
    this.contacts.instanceColor!.needsUpdate = true;
  }

  /** True on a phone held upright, where the piles lie above and below the board. */
  get tall() {
    return this.clear === PLAN.tall;
  }

  /** Where a spot of the plan is on the ground. It moves as `like` does: by default, as the large thing it lies against. */
  at(x: number, z: number, like: Spot = this.taken.find((t) => t.r > 0.65 && Math.hypot(t.x - x, t.z - z) < t.r + 0.7) ?? { x, z }): Spot {
    return { x: x + shift(like.x, this.clear.x, this.real.x), z: z + shift(like.z, this.clear.z, this.real.z) };
  }

  /** How far a point is outside the playing area; negative inside it. */
  outside(x: number, z: number, area = this.clear) {
    const dx = Math.abs(x) - area.x;
    const dz = Math.abs(z) - area.z;
    return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
  }

  /** Whether a spot on the ground is in view during a game, and not only from the home page. */
  near(x: number, z: number) {
    return this.outside(x, z, this.real) < 2.5;
  }

  take(x: number, z: number, r: number) {
    this.taken.push({ x, z, r });
  }
  free(x: number, z: number, r: number) {
    if (this.edge) {
      // the table's corners are rounded
      const [dx, dz] = [Math.abs(x) - this.edge.x + 1, Math.abs(z) - this.edge.z + 1];
      if ((dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)) > 0.85 - r) return false;
    }
    return this.outside(x, z) > r && this.taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
  }
  /** The same for a spot on the ground itself, where something grows that cannot be moved. */
  open(x: number, z: number, r: number) {
    return (
      this.outside(x, z, this.real) > r &&
      this.taken.every((t) => {
        const p = this.at(t.x, t.z, t);
        return Math.hypot(p.x - x, p.z - z) > t.r + r;
      })
    );
  }
  /** Whether something this large would leave the words on the ground uncovered. */
  blank(x: number, z: number, r: number) {
    if (!this.words) return true;
    const { w, h, turn } = this.words;
    const [dx, dz, c, s] = [x - this.words.x, z - this.words.z, Math.cos(turn), Math.sin(turn)];
    return Math.abs(dx * c - dz * s) > w + r || Math.abs(dx * s + dz * c) > h + r;
  }

  /**
   * Puts something large down at a spot of the plan, or where that `snap`s to on the ground, and keeps everything
   * else `r` away from it. What may stand `behind` the bars of the interface goes away only for the edge of the window.
   */
  stand(o: THREE.Object3D, x: number, z: number, turn: number, r: number, { snap = (s: Spot) => s, behind = false } = {}): Place {
    this.take(x, z, r);
    const at = this.show(o, snap(this.at(x, z)), turn, r, behind);
    const size = this.blank(at.x, at.z, r) ? 1 : 0;
    o.position.set(at.x, o.position.y, at.z);
    o.rotation.y = turn;
    o.scale.setScalar(size);
    return { ...at, size };
  }

  /**
   * A large thing is either properly in the picture or not at all. One that the edge of the window or a bar would
   * cut to a sliver goes straight out of sight, the shorter way and with the dark patch around its foot. It never
   * comes nearer to the board for that; at most its shadow still reaches in.
   */
  private show(o: THREE.Object3D, at: Spot, turn: number, r: number, behind: boolean): Spot {
    if (!this.sight) return at;
    let points = this.outlines.get(o);
    if (!points) this.outlines.set(o, (points = outline(o)));
    this.m.makeRotationY(turn).setPosition(at.x, o.position.y, at.z);
    const seen = points.map((p) => p.clone().applyMatrix4(this.m));
    if (this.sight.share(seen, behind) >= ENOUGH) return at;
    for (let a = 0; a < 6.28; a += 0.4) seen.push(new THREE.Vector3(at.x + Math.cos(a) * r, 0, at.z + Math.sin(a) * r));
    const out = { x: this.sight.way(seen, this.v.set(Math.sign(at.x), 0, 0)), z: this.sight.way(seen, this.v.set(0, 0, Math.sign(at.z))) };
    return out.x < out.z ? { x: at.x + Math.sign(at.x) * out.x, z: at.z } : { x: at.x, z: at.z + Math.sign(at.z) * out.z };
  }

  /** A soft dark patch: half sizes, turn, strength. Under something heavy its middle, `core`, is evenly dark. */
  touch({ x, z, size }: Place, rx: number, rz: number, turn: number, strength: number, core = 0) {
    const i = this.contacts.count;
    if (i >= MAX_CONTACTS) return;
    this.m.makeRotationY(turn).scale(this.v.set(rx * size, 1, rz * size)).setPosition(x, 0, z);
    this.contacts.setMatrixAt(i, this.m);
    this.contacts.setColorAt(i, this.c.setRGB(strength, core, core ? 0.12 : 0.045));
    this.contacts.count++;
  }

  /**
   * Spots for litter. Whoever sat down to play swept the ground first, so `swept` of it lies in
   * an uneven band along the edge of the playing area and the rest is thinly strewn beyond.
   * Returns where they are on the ground.
   */
  scatter(rand: Rand, n: number, o: { size: number; swept: number; reach: number; keep?: boolean }): Spot[] {
    const { x: cx, z: cz } = this.clear;
    const spots: Spot[] = [];
    for (let tries = n * 40; tries > 0 && spots.length < n; tries--) {
      let x: number;
      let z: number;
      if (spots.length < n * o.swept) {
        const along = rand.next() * 4 * (cx + cz);
        const out = 0.12 + o.size - Math.log(1 - rand.next() * 0.97) * 0.5;
        const horizontal = along < 4 * cx;
        const t = horizontal ? along - 2 * cx : along - 4 * cx - 2 * cz;
        const side = t < 0 ? -1 : 1;
        const u = Math.abs(t) - (horizontal ? cx : cz);
        x = horizontal ? u : side * (cx + out);
        z = horizontal ? side * (cz + out) : u;
        if (field(x * 0.7 + 3, z * 0.7) < 0.2 + 0.75 * rand.next()) continue;
      } else {
        x = rand.range(-1, 1) * (cx + o.reach);
        z = rand.range(-cz - o.reach * 1.25, cz + o.reach * 0.6);
        const d = this.outside(x, z);
        if (field(x * 0.42 + 9, z * 0.42 + 4) < 0.25 + 0.65 * rand.next() || rand.next() > Math.exp(-Math.max(0, d - 2) / 7)) continue;
      }
      if (!this.free(x, z, o.size)) continue;
      spots.push(this.at(x, z));
      if (o.keep) this.take(x, z, o.size * 0.8);
    }
    return spots;
  }
}
