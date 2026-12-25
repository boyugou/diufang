import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { field } from './layout';
import { rgb, type Kit, type Rand } from './kit';
import { tube } from './tube';
import { beam, woodMaterial } from './wood';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const LONG = 5.2;
/** Thicker at one end, so that it goes round in a ring by itself. */
const [THICK, THIN] = [1.66, 1.44];
const RIBS = 16;
/** Each end has a hole in its middle for the pin on which it turns. */
const HOLE = 0.27;

/** The stone lies along x. `aStone`: how worn it is there, how far down in a groove, and 1 on its ends. */
function stone(kit: Kit): THREE.BufferGeometry {
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const [per, steps] = [kit.fine(5, 3), kit.fine(20, 7)];
  const sides = RIBS * per;
  const row = (points: [x: number, r: number, a: number, worn: number, deep: number, end: number][]) => {
    const from = pos.length / 3;
    for (const [x, r, a, worn, deep, end] of points) {
      pos.push(x, Math.sin(a) * r, Math.cos(a) * r);
      at.push(worn, deep, end);
    }
    return from;
  };
  const join = (a: number, b: number) => {
    for (let j = 0; j < sides; j++) index.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
  };
  // the last side ends exactly where the first begins, or one would see through the stone there
  const angle = (j: number) => ((j % sides) / sides) * Math.PI * 2;
  const round = (t: number, a: number) => {
    const g = Math.abs(((a / (Math.PI * 2)) * RIBS + 100) % 1 - 0.5) * 2; // 0 on a rib, 1 in a groove
    const wear = field(t * 5 + 3, Math.cos(a) * 3 + 9) * 0.6 + field(t * 13, Math.sin(a) * 6 + 20) * 0.4;
    const groove = THREE.MathUtils.smoothstep(g, 0.42 + 0.22 * wear, 1);
    const rim = Math.min(t, 1 - t) * LONG;
    const chip = Math.max(0, field(a * 5.5 + (t < 0.5 ? 0 : 50), 7.7) - 0.62) * 0.75;
    const r = THREE.MathUtils.lerp(THICK, THIN, t);
    return {
      r: r - 0.135 * groove * (1 - 0.35 * wear) - 0.05 * g * g - 0.05 * wear - (0.07 + chip) * Math.exp(-Math.pow(rim / (0.09 + chip * 0.5), 2)) + 0.025 * (field(a * 2.2, t * 6 + 40) - 0.5),
      worn: (1 - groove) * (0.55 + 0.45 * wear),
      deep: groove,
    };
  };
  let last = -1;
  for (let i = 0; i <= steps; i++) {
    // more of them near the ends, where the edge is broken
    const u = i / steps;
    const t = u - (0.55 * Math.sin(u * Math.PI * 2)) / (Math.PI * 2);
    const from = row(Array.from({ length: sides + 1 }, (_, j) => {
      const a = angle(j);
      const { r, worn, deep } = round(t, a);
      return [(t - 0.5) * LONG, r, a, worn, deep, 0];
    }));
    if (last >= 0) join(last, from);
    last = from;
  }
  for (const end of [0, 1]) {
    let ring = -1;
    // hewn flat by eye, a little hollow towards the hole
    for (const k of [1, 0.93, 0.7, 0.42, HOLE / 1.5, HOLE / 1.55, 0]) {
      const from = row(Array.from({ length: sides + 1 }, (_, j) => {
        const a = angle(j);
        const { r, deep } = round(end, a);
        const inward = k > 0.95 ? 0 : k < 0.18 ? 0.55 : 0.05 * (1 - k) + 0.03 * field(Math.cos(a) * k * 5 + 30, Math.sin(a) * k * 5) - 0.05;
        const away = k < 0.95 && k > 0.18 ? k * THREE.MathUtils.lerp(r, (THICK + THIN) / 2, 0.6) : k * r;
        return [(end - 0.5) * (LONG - 2 * inward), away, a, 0.2, k > 0.95 ? deep : 0, 1];
      }));
      if (ring >= 0) end ? join(ring, from) : join(from, ring);
      ring = from;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aStone', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // the seam along which the first and the last side meet
  const n = g.attributes.normal;
  const [a, b] = [V(0, 0, 0), V(0, 0, 0)];
  for (let i = 0; i < n.count; i += sides + 1) {
    a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, i + sides)).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
    n.setXYZ(i + sides, a.x, a.y, a.z);
  }
  return g;
}

/** Bluish limestone, hewn with a pointed chisel, polished where it has rolled, with loess and dust of chaff in every hollow. */
function stoneMaterial(kit: Kit) {
  return kit.surface({
    name: 'roller',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec3 aStone; varying vec3 vStone;',
    vertex: 'vStone = aStone;',
    fragment: /* glsl */ `
      varying vec3 vStone;
      #ifdef LIGHT
      // without a relief the marks on the stone have to be told by colour alone
      const float TOLD = 2.4, FINER = .55;
      #else
      const float TOLD = 1., FINER = 1.;
      #endif
      // noise, or its mean where the pixels are too coarse for it and it would show as a grid of dots
      float grain(vec3 q, float f){ return mix(.5, noise(q*f), seen(.45*f*length(fwidth(vQ)))); }
      // the marks of a pointed chisel, side by side at a slant, wherever nothing has worn them away
      float hewn(vec3 q){
        vec2 p = vStone.z > .5 ? q.yz*vec2(1., .8) : vec2(q.x, atan(q.y, q.z)*1.5);
        float u = (p.x*.55 + p.y)*7.5 + 1.3*noise(q*1.7);
        return smoothstep(.3,1., sin(u*6.283)*.5+.5)*smoothstep(.42,.60, noise(vec3(p*3.1, floor(u+.25))))*seen(12.*FINER*length(fwidth(vQ)));
      }
      // small and ragged, where a harder grain fell out
      float pocks(vec3 q){ return smoothstep(.60,.78, .62*noise(q*19.+3.)+.38*noise(q*41.))*smoothstep(.42,.62, noise(q*2.3+5.))*seen(14.*FINER*length(fwidth(vQ))); }
      float relief(vec3 q){
        float rough_ = 1.-.8*vStone.x;
        // the ends were broken off in facets, and the edges between those are worn by now
        float facet = abs(noise(q*4.3+2.)-.5);
        float h = .075*facet*facet/(facet+.16)*vStone.z + .030*fbm(q*3.1)*rough_;
        #ifndef LIGHT
        h += (.016*grain(q, 13.) + .006*grain(q, 31.))*rough_ - .014*hewn(q)*rough_ - .012*pocks(q);
        #endif
        return h;
      }
      void surf(inout Surf s){
        vec3 q = vQ; float n = fbm(q*1.3), m = fbm(q*5.+4.), g = .35*grain(q, 46.)+.4*grain(q+.3, 21.)+.25*grain(q+.6, 9.);
        vec3 c = mix(${rgb('#74716a')}, ${rgb('#a8a294')}, smoothstep(.25,.75, .6*n+.5*m));
        c *= .74+.50*g;
        c = mix(c, ${rgb('#d8d2c2')}, .28*smoothstep(.70,.92, grain(q+.2, 23.))*smoothstep(.35,.65, noise(q*1.7+1.)));
        c = mix(c, ${rgb('#5f635f')}, .5*smoothstep(.62,.8, noise(q*vec3(1.6,5.,5.)+2.)));
        c = mix(c, c*1.22+.02, vStone.x*.7);
        c *= 1.-.22*TOLD*hewn(q)*(1.-vStone.x);
        c *= 1.-.32*TOLD*pocks(q);
        // earth and chaff have settled in the grooves, and on whatever lies near the ground
        float up = smoothstep(.0,.9, normalize(vNormal*mat3(viewMatrix)).y);
        float dust = max(vStone.y*.95, smoothstep(.5,.75, fbm(q*2.6+8.))*(.35+.4*up));
        c = mix(c, ${rgb('#c9a871')}*(.8+.4*m), .82*dust*(1.-.55*vStone.x));
        // dirt sits at the very bottom, where hardly any light gets to
        c *= 1.-.6*smoothstep(.65,1., vStone.y)*(1.-vStone.z);
        float hole = vStone.z*(1.-smoothstep(${(HOLE * 0.98).toFixed(3)}, ${(HOLE * 1.1).toFixed(3)}, length(q.yz)));
        c = mix(c, ${rgb('#2b2119')}, hole);
        s.colour = c;
        s.rough = mix(.93, .56, vStone.x*(1.-dust));
        // more light comes up from the pale floor than down from the sky
        s.open = .74*(1.-.45*vStone.y)*(1.-.8*hole);
        s.glow = c*vec3(.105,.088,.062)*(1.-.4*vStone.y)*(1.-hole);
      }`,
  });
}

/** What makes it a rope are the strands, and those are in its surface. */
function rope(kit: Kit, path: THREE.Vector3[], r: number, steps: number) {
  return tube(path, { steps: kit.fine(steps, 12), sides: kit.fine(7, 4), caps: 0, radius: () => r });
}

function ropeMaterial(kit: Kit, turns: number) {
  return kit.surface({
    name: 'rope',
    vertexPars: 'attribute vec2 aRound; varying vec2 vRound;',
    vertex: 'vRound = aRound;',
    fragment: /* glsl */ `
      varying vec2 vRound;
      void surf(inout Surf s){
        float strand = abs(cos(1.5*vRound.x + vRound.y*${turns.toFixed(1)})), hair = noise(vec3(vRound.x*5., vRound.y*${(turns * 5).toFixed(1)}+vRound.x*9., 2.));
        s.colour = mix(${rgb('#5f4a2e')}, ${rgb('#b39a6c')}, strand*(.5+.6*hair));
        s.rough = .9;
        s.open = .35+.65*strand;
      }`,
  });
}

export interface Roller {
  object: THREE.Group;
  /** half its length, and its radius in the middle */
  half: number;
  radius: number;
}

/**
 * The stone roller of the threshing floor, thicker at one end, in the wooden frame it is drawn by. When nobody draws it
 * the frame hangs on its two pins and has tipped forward until the bar with the rope lies on the ground.
 */
export function roller(kit: Kit, rand: Rand): Roller {
  const object = new THREE.Group();
  const radius = (THICK + THIN) / 2;
  const body = kit.mesh(kit.keep(stone(kit)), stoneMaterial(kit));
  body.rotation.set(0.35, 0, Math.asin((THICK - THIN) / LONG));
  body.position.y = radius - 0.03;
  object.add(body);

  const [reach, wide] = [2.32, LONG / 2 + 0.42];
  const tip = Math.asin((radius - 0.27) / reach);
  const frame = new THREE.Group();
  const bars: THREE.BufferGeometry[] = [];
  const bar = (from: THREE.Vector3, to: THREE.Vector3, w: number, h: number) => bars.push(beam(kit, from, to, w, h, rand));
  for (const s of [-1, 1]) {
    bar(V(s * wide, 0, -reach - 0.42), V(s * wide, 0, reach + 0.42), 0.38, 0.5);
    // the pin, worn thin
    bars.push(beam(kit, V(s * (wide + 0.3), 0, 0), V(s * (LONG / 2 - 0.3), 0, 0), 0.26, 0.26, rand));
  }
  bar(V(-wide - 0.4, 0, reach), V(wide + 0.4, 0, reach), 0.44, 0.42);
  bar(V(-wide - 0.36, 0, -reach), V(wide + 0.36, 0, -reach), 0.4, 0.4);
  const wood = kit.keep(mergeGeometries(bars)!);
  for (const b of bars) b.dispose();
  frame.add(kit.mesh(wood, woodMaterial(kit, 'frame', { pale: '#a08d6f', dark: '#574a37', dust: '#c4a878', gloss: 0.8 })));
  frame.position.y = radius - 0.03;
  frame.rotation.x = tip;
  object.add(frame);

  // the rope is tied to the lower bar at two places, and the rest of it lies where it was dropped
  const low = V(0, radius - Math.sin(tip) * reach, Math.cos(tip) * reach);
  const turns = 150;
  const knots = [-1.5, 1.5].map((x) => V(x, low.y, low.z));
  const loop = [knots[0], knots[0].clone().add(V(0.15, -0.1, 0.4)), V(-0.7, 0.09, low.z + 1.15), V(0.3, 0.09, low.z + 1.5), V(1.1, 0.09, low.z + 1.05), knots[1].clone().add(V(-0.1, -0.1, 0.4)), knots[1]];
  const tail = [V(0.26, 0.2, low.z + 1.38), V(0.55, 0.1, low.z + 1.95), V(1.5, 0.09, low.z + 2.35), V(2.55, 0.09, low.z + 2.0), V(3.1, 0.09, low.z + 2.45), V(2.9, 0.09, low.z + 3.0)];
  const coils = knots.map(({ x, y, z }) => Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI * 6;
    return V(x - 0.18 + (i / 24) * 0.36, y + Math.sin(a) * 0.3, z + Math.cos(a) * 0.31);
  }));
  const lines = [loop, tail, ...coils].map((path, i) => rope(kit, path, 0.075, i < 2 ? 44 : 60));
  const all = kit.keep(mergeGeometries(lines)!);
  for (const l of lines) l.dispose();
  object.add(kit.mesh(all, ropeMaterial(kit, turns)));
  return { object, half: LONG / 2, radius };
}
