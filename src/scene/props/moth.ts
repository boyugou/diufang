import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Flame } from './flame';
import { Rand, rgb, type Kit } from './kit';
import { tube } from './tube';

/** One pair of wings of the right side, spread flat: x outwards, z towards the head. */
function wings(kit: Kit): THREE.BufferGeometry {
  const parts = [
    // forewing, then hindwing: leading edge and trailing edge from the root outwards
    { lead: (u: number) => [0.012 + u * 0.33, 0.045 + 0.1 * Math.sin(u * 1.35)], trail: (u: number) => [0.012 + u * 0.27, 0.0 - 0.055 * Math.sin(u * 2.4) + 0.01 * u], y: 0.004, kind: 0 },
    { lead: (u: number) => [0.012 + u * 0.24, 0.012 + 0.012 * Math.sin(u * 3)], trail: (u: number) => [0.012 + u * 0.13, -0.035 - 0.16 * Math.sin(u * 1.5)], y: -0.003, kind: 1 },
  ].map(({ lead, trail, y, kind }) => {
    const pos: number[] = [];
    const at: number[] = [];
    const index: number[] = [];
    const [n, m] = [kit.fine(12), kit.fine(7)];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const [u, v] = [i / n, j / m];
        const [ax, az] = lead(u);
        const [bx, bz] = trail(u);
        // the outer margin is rounded
        const x = THREE.MathUtils.lerp(ax, bx, v) + 0.035 * Math.sin(v * Math.PI) * u;
        pos.push(x, y + 0.012 * Math.sin(v * 3.1) * u, THREE.MathUtils.lerp(az, bz, v));
        at.push(u, v, kind);
        if (i && j) {
          const q = i * (m + 1) + j;
          index.push(q - m - 2, q - 1, q - m - 1, q - m - 1, q - 1, q);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 3));
    g.setIndex(index);
    return g;
  });
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  parts.forEach((p) => p.dispose());
  return g;
}

/** Head, body and feelers. It wears the same coat as the wings, which know it by the third number of `aAt`. */
function thorax(kit: Kit): THREE.BufferGeometry {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const parts = [
    tube([V(0, 0, -0.17), V(0, 0.006, -0.06), V(0, 0.01, 0.05), V(0, 0.004, 0.12)], {
      steps: kit.fine(18),
      sides: kit.fine(10),
      radius: (t, a) => (0.036 * Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * Math.pow(t, 0.85))), 0.6) * (1 + 0.28 * Math.exp(-Math.pow((t - 0.72) / 0.12, 2))) - 0.012 * Math.exp(-Math.pow((t - 0.87) / 0.03, 2))) * (1 + 0.05 * Math.sin(a * 6 + t * 40)),
    }),
    ...[-1, 1].map((s) => tube([V(0.008 * s, 0.012, 0.115), V(0.05 * s, 0.03, 0.18), V(0.105 * s, 0.028, 0.21)], { steps: kit.fine(8), sides: 3, radius: (t) => 0.0045 * (1 - 0.6 * t) })),
  ];
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  g.deleteAttribute('aRound');
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [0, 0, 2]).flat(), 3));
  return g;
}

/** Where a moth sits when it has had enough, on the ground. */
export interface Perch {
  x: number;
  z: number;
  turn: number;
}

const smooth = THREE.MathUtils.smoothstep;
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

/**
 * A dust-coloured moth that cannot leave the light alone. It circles for `flight` seconds,
 * comes down near the lamp and rests with its wings folded for `sit` seconds, and goes up again.
 */
class Moth {
  readonly object = new THREE.Group();
  readonly perch = new THREE.Vector3();
  turn = 0;
  private right: THREE.Mesh;
  private left: THREE.Mesh;
  private phase: number[];
  /** how fast it goes round, and which way */
  private pace: number;
  private at = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private look = new THREE.Matrix4();
  private seated = new THREE.Quaternion();

  constructor(
    private kit: Kit,
    parts: { wing: THREE.BufferGeometry; other: THREE.BufferGeometry; body: THREE.BufferGeometry; coat: THREE.Material },
    private o: { seed: number; flight: number; sit: number; size: number },
    private fire: Flame,
  ) {
    const r = new Rand(o.seed);
    this.phase = [r.range(0, 6), r.range(0, 6), r.range(0, 6), r.range(0, 6)];
    this.pace = r.sign() * r.range(1.6, 2.3);
    this.right = kit.mesh(parts.wing, parts.coat);
    this.left = kit.mesh(parts.other, parts.coat);
    this.object.add(this.right, this.left, kit.mesh(parts.body, parts.coat));
    this.object.scale.setScalar(o.size);
  }

  /** Round the flame, low in front of it and high behind, so that it never hides it. */
  private path(t: number, out: THREE.Vector3) {
    const [a, b, c, d] = this.phase;
    const turn = this.pace * t + 2 * d + 0.8 * Math.sin(t * 0.83 + a) + 0.3 * Math.sin(t * 2.7 + b);
    const far = 1.02 + 0.2 * Math.sin(t * 0.71 + c) + 0.07 * Math.sin(t * 3.1 + d);
    const z = Math.sin(turn) * far;
    return out.set(Math.cos(turn) * far, 0.34 - 0.36 * z + 0.12 * Math.sin(t * 1.13 + b) + 0.05 * Math.sin(t * 5.7 + a), z).add(this.fire.at);
  }

  fly(time: number) {
    const { o, at, ahead, perch } = this;
    const { still, light } = this.kit;
    const t = (time + o.seed * 7.3) % (o.flight + o.sit);
    // 0 in the air … 1 sitting
    const down = still ? 1 : Math.max(smooth(t, o.flight - 1.4, o.flight), 1 - smooth(t, 0, 0.9));
    this.path(time, at);
    this.path(time + 0.05, ahead).sub(at);
    if (at.distanceTo(this.fire.at) < 0.86) this.fire.disturb(0.3);
    at.lerp(perch, down);
    at.y += 0.3 * Math.sin(Math.PI * down);
    // So near the light its shadow would sweep across the whole board: it has one only at rest.
    for (const m of this.object.children) m.castShadow = !light && down > 0.98;
    this.object.position.copy(at);
    this.look.lookAt(ahead, ORIGIN, UP);
    this.object.quaternion.setFromRotationMatrix(this.look).slerp(this.seated.setFromAxisAngle(UP, this.turn), smooth(down, 0.55, 1));
    const folded = smooth(down, 0.93, 1);
    // At rest it shivers its wings now and then.
    const shiver = still ? 0 : folded * 0.18 * Math.max(0, Math.sin(time * 1.3 + this.phase[0]) - 0.8) * Math.sin(time * 60);
    const lift = THREE.MathUtils.lerp(Math.sin(time * 74 + this.phase[0]) * 1.02 + 0.22, -0.2 + shiver * 4, folded);
    this.right.rotation.set(0, folded * 0.82, lift, 'YXZ');
    this.left.rotation.set(0, -folded * 0.82, -lift, 'YXZ');
  }
}

export interface Moths {
  object: THREE.Group;
  settle(perches: Perch[]): void;
  fly(time: number): void;
}

export function moths(kit: Kit, fire: Flame): Moths {
  const wing = kit.keep(wings(kit));
  const other = kit.keep(wing.clone().scale(-1, 1, 1));
  const idx = other.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const k = idx.getX(i);
    idx.setX(i, idx.getX(i + 1));
    idx.setX(i + 1, k);
  }
  const coat = kit.surface(
    {
      name: 'moth',
      thin: 0.022,
      uniforms: { uFire: fire.uniforms.uFire },
      vertexPars: 'attribute vec3 aAt; varying vec3 vAt; uniform vec3 uFire; varying float vNear;',
      // Eyes used to a lamp do not see its nearest surroundings burnt out; a camera would.
      vertex: 'vAt = aAt; vNear = mix(.42, 1.15, smoothstep(.6, 2.6, distance((modelMatrix*vec4(position, 1.)).xyz, uFire+vec3(0.,.8,0.))));',
      fragment: /* glsl */ `
        varying vec3 vAt; varying float vNear;
        void surf(inout Surf s){
          s.rough = .95;
          if(vAt.z > 1.5){
            float ring = .5+.5*sin(vQ.z*150.), hair = noise(vQ*vec3(230.,230.,60.));
            s.colour = mix(${rgb('#66573f')}, ${rgb('#a08d70')}, hair)*(vQ.z < -.02 ? .7+.4*ring : 1.)*vNear;
            return;
          }
          float u = vAt.x, v = vAt.y, side = abs(vQ.x);
          float n = fbm(vec3(side*16., vQ.z*16., vAt.z*3.)), f = noise(vec3(side*90., vQ.z*90., 1.));
          vec3 c;
          if(vAt.z < .5){
            // Folded over the pale hindwings the dark forewings are all one sees of it at rest: a grey-brown
            // ground, two wavy lines with a smudge between them, a pale hem.
            c = mix(${rgb('#43362b')}, ${rgb('#83705a')}, n);
            float wave = .022*sin(v*15.)+.05*(noise(vec3(v*9., 2., 5.))-.5);
            c = mix(c, ${rgb('#c9b795')}, .7*smoothstep(.022,.0,abs(u-.47-wave)) + .7*smoothstep(.022,.0,abs(u-.79-wave)));
            c = mix(c, ${rgb('#231a14')}, .8*smoothstep(.030,.0,abs(u-.42-wave)) + .7*smoothstep(.026,.0,abs(u-.74-wave)));
            c = mix(c, ${rgb('#1f1712')}, .8*smoothstep(.085,.03,length(vec2(u-.58,(v-.34)*.5))));
          } else c = mix(${rgb('#a9977a')}, ${rgb('#d2c3a4')}, n);
          // a fringe of loose scales along the edge
          c = mix(c, ${rgb('#53443a')}, .6*smoothstep(.92,.97,u)*(.5+.5*sin(v*70.)));
          s.colour = c*(.78+.36*f)*vNear; s.through = s.colour*.6;
        }`,
    },
    { side: THREE.DoubleSide },
  );
  const parts = { wing, other, body: kit.keep(thorax(kit)), coat };
  const all = kit.shapes([
    { seed: 5, flight: 23, sit: 9, size: 0.62 },
    { seed: 19, flight: 11, sit: 37, size: 0.5 },
  ]).map((o) => new Moth(kit, parts, o, fire));
  const object = new THREE.Group();
  object.add(...all.map((m) => m.object));
  return {
    object,
    settle(perches) {
      all.forEach((m, i) => {
        m.perch.set(perches[i].x, 0.045, perches[i].z);
        m.turn = perches[i].turn;
        if (kit.still) m.fly(0);
      });
    },
    fly(time) {
      for (const m of all) m.fly(time);
    },
  };
}
