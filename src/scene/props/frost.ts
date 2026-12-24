import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit, type Rand } from './kit';
import { field } from './layout';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const FRUIT_R = 0.56;
export const FRUIT_H = 0.45;

/** Lies on a persimmon's skin at polar angle p (0 at the stalk) and azimuth a. */
function skin(p: number, a: number, out: THREE.Vector3) {
  const s = Math.sin(p);
  const c = Math.cos(p);
  // four faint cushions, a dimple under the stalk, a small point below
  const r = FRUIT_R * Math.pow(s, 0.86) * (1 + 0.022 * Math.cos(4 * a) * s * s);
  const y = FRUIT_H * Math.sign(c) * Math.pow(Math.abs(c), 0.94) - 0.085 * Math.exp(-Math.pow(p / 0.3, 2)) + (p > 2.9 ? -0.012 * (p - 2.9) * 4 : 0);
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** A persimmon with its dry calyx, standing on its blossom end; the middle of the fruit is the origin. */
export function persimmon(kit: Kit, rand: Rand): THREE.BufferGeometry {
  const pos: number[] = [];
  const kind: number[] = [];
  const index: number[] = [];
  const v = V(0, 0, 0);
  const [rows, cols] = [kit.fine(40), kit.fine(56, 28)];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      skin((i / rows) * Math.PI, (j / cols) * Math.PI * 2, v);
      pos.push(v.x, v.y, v.z);
      kind.push(0, i / rows);
      if (i && j) {
        const q = i * (cols + 1) + j;
        index.push(q - cols - 2, q - 1, q - cols - 1, q - cols - 1, q - 1, q);
      }
    }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
  body.setIndex(index);
  body.computeVertexNormals();

  // The calyx: four broad lobes that dried hard, their tips curling off the fruit.
  const cp: number[] = [];
  const ck: number[] = [];
  const ci: number[] = [];
  const rings = kit.fine(9);
  // a vertex in every notch between two lobes
  const round = 8 * kit.fine(8);
  const curl = [0, 1, 2, 3].map(() => rand.range(0.06, 0.17));
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      const lobe = Math.pow(Math.abs(Math.cos(2 * a)), 0.55);
      const k = i / rings;
      const reach = (0.17 + 0.235 * lobe) * (1 + 0.03 * Math.sin(a * 13));
      const r = k * reach;
      skin(Math.asin(Math.min(1, Math.pow(r / FRUIT_R, 1 / 0.86))), a, v);
      const up = curl[Math.floor(((a + Math.PI / 4) / (Math.PI / 2)) % 4)];
      const lift = 0.014 + up * Math.pow(k, 2.6) * lobe + 0.012 * Math.sin(a * 7 + i) * k;
      cp.push(v.x, v.y + lift, v.z);
      ck.push(1 + k * 0.9, lobe);
      if (i && j) {
        const q = i * (round + 1) + j;
        ci.push(q - round - 2, q - round - 1, q - 1, q - round - 1, q, q - 1);
      }
    }
  const calyx = new THREE.BufferGeometry();
  calyx.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
  calyx.setAttribute('aKind', new THREE.Float32BufferAttribute(ck, 2));
  calyx.setIndex(ci);
  calyx.computeVertexNormals();

  const top = FRUIT_H - 0.085;
  const stub = tube([V(0, top - 0.03, 0), V(0.01, top + 0.08, 0.01), V(0.05, top + 0.2, 0.02)], { steps: kit.fine(8), sides: kit.fine(9), caps: 0, radius: (t) => 0.036 + 0.02 * t * t + 0.004 * Math.sin(t * 20) });
  stub.setAttribute('aKind', new THREE.Float32BufferAttribute(Float32Array.from({ length: stub.attributes.position.count * 2 }, (_, i) => (i % 2 ? stub.attributes.aRound.getY((i - 1) / 2) : 3)), 2));
  stub.deleteAttribute('aRound');
  const g = mergeGeometries([body, calyx, stub])!;
  for (const p of [body, calyx, stub]) p.dispose();
  return g;
}

export function persimmonMaterial(kit: Kit) {
  return kit.surface(
    {
      name: 'persimmon',
      vertexPars: 'attribute vec2 aKind; varying vec2 vKind;',
      vertex: 'vKind = aKind;',
      relief: !kit.light,
      fragment: /* glsl */ `
        varying vec2 vKind;
        float relief(vec3 q){
          if(vKind.x > .5) return .010*noise(q*vec3(24.,9.,24.)) + .004*noise(q*60.);
          return .012*noise(q*3.1) + .0010*noise(q*38.);
        }
        void surf(inout Surf s){
          float n = fbm(vQ*2.6), f = noise(vQ*44.);
          if(vKind.x < .5){
            vec3 c = mix(${rgb('#d8430f')}, ${rgb('#ee7a1c')}, smoothstep(.3,.75,n));
            c = mix(c, ${rgb('#f2a03a')}, .55*smoothstep(.36,.12,vKind.y));
            // wind scars, and the dark point where the flower was
            vec3 e = vec3(vQ.x*2.+vQ.y*3., vQ.y*13.-vQ.x*4., vQ.z*7.);
            float scar = smoothstep(.70,.76, noise(e+5.))*smoothstep(.45,.6,noise(vQ*2.1+8.));
            c = mix(c, ${rgb('#5a2a14')}, .6*scar);
            c = mix(c, ${rgb('#2a150c')}, smoothstep(.975,.988,vKind.y));
            // the waxy bloom it grew
            float bloom = .16*smoothstep(.35,.75,fbm(vQ*5.+3.));
            s.colour = mix(c, vec3(.82,.72,.68), bloom);
            s.rough = .3 + .35*bloom + .3*scar + .06*f;
            // ripe flesh lets light wander through it
            s.glow = ${rgb('#e8480c')}*(.035+.03*n);
          } else if(vKind.x < 2.5){
            float k = (vKind.x-1.)/.9;
            vec3 c = mix(${rgb('#7d6c48')}, ${rgb('#b8a479')}, n*.6+.5*f*k);
            c = mix(c, ${rgb('#5b4429')}, .6*smoothstep(.8,1.,k));
            s.colour = c*(.8+.35*f); s.rough = .85; s.open = .55+.45*k;
          } else {
            s.colour = mix(${rgb('#4a3827')}, ${rgb('#7d6850')}, f)*mix(1., 1.5, smoothstep(1.02,1.15,vKind.y)); s.rough = .9;
          }
        }`,
    },
    { side: THREE.DoubleSide },
  );
}

/** How high the skin of a tilted fruit is above its centre at x, z, or null beside it. */
function crown(x: number, z: number, axis: THREE.Vector3) {
  // p·p/R² + (p·a)²(1/H²-1/R²) = 1, solved for the upper y
  const A = 1 / (FRUIT_R * FRUIT_R);
  const k = 1 / (FRUIT_H * FRUIT_H) - A;
  const d = x * axis.x + z * axis.z;
  const a = A + k * axis.y * axis.y;
  const b = 2 * k * d * axis.y;
  const c = A * (x * x + z * z) + k * d * d - 1;
  const disc = b * b - 4 * a * c;
  return disc < 0 ? null : (-b + Math.sqrt(disc)) / (2 * a);
}

/** Snow that settled on a fruit whose stalk points along `axis`: thick in the middle, broken at the edge. */
export function snowCap(kit: Kit, axis: THREE.Vector3, seed: number, thick: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const rings = kit.fine(14);
  const round = kit.fine(48);
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      const edge = FRUIT_R * (0.52 + 0.42 * field(ca * 1.6 + seed, sa * 1.6 + seed * 2) + 0.07 * field(ca * 5 + seed, sa * 5));
      const k = Math.min(1, i / (rings - 1));
      const r = edge * Math.sin((k * Math.PI) / 2);
      const [x, z] = [ca * r, sa * r];
      const base = crown(x, z, axis) ?? 0;
      const puff = thick * Math.pow(Math.max(0, 1 - k * k), 0.42) * (0.75 + 0.5 * field(x * 5 + seed, z * 5));
      // the last ring turns under, so that the edge has a body
      pos.push(i === rings ? x * 0.93 : x, base + (i === rings ? -0.02 : 0.012 + puff), i === rings ? z * 0.93 : z);
      if (i && j) {
        const q = i * (round + 1) + j;
        index.push(q - round - 2, q - round - 1, q - 1, q - round - 1, q, q - 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFade', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The snow a thing pushed up when it sank in: a soft ring that runs out into the ground. */
export function snowBank(kit: Kit, radius: number, height: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const fade: number[] = [];
  const index: number[] = [];
  const rings = kit.fine(14);
  const round = kit.fine(56);
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      const k = i / rings;
      const wide = 0.42 + 0.3 * field(ca * 1.4 + seed, sa * 1.4);
      const r = radius - 0.12 + (wide + 0.12) * k;
      const h = height * (0.55 + 0.8 * field(ca * 1.8 + seed * 3, sa * 1.8)) * Math.exp(-Math.pow((k - 0.24) / 0.27, 2));
      pos.push(ca * r, h + 0.012 * field(ca * r * 6, sa * r * 6 + seed) * (1 - k) - 0.012 * k, sa * r);
      fade.push(1 - THREE.MathUtils.smoothstep(k, 0.5, 0.98));
      if (i && j) {
        const q = i * (round + 1) + j;
        index.push(q - round - 2, q - round - 1, q - 1, q - round - 1, q, q - 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFade', new THREE.Float32BufferAttribute(fade, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function snowMaterial(kit: Kit, fading: boolean) {
  return kit.surface(
    {
      name: fading ? 'snow-soft' : 'snow',
      relief: true,
      vertexPars: 'attribute float aFade; varying float vFade; varying vec3 vWorld;',
      vertex: `vFade = aFade;
        #ifdef USE_INSTANCING
          vWorld = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
          vWorld = (modelMatrix*vec4(position,1.)).xyz;
        #endif`,
      fragment: /* glsl */ `
        varying float vFade; varying vec3 vWorld;
        float relief(vec3 q){ return .010*noise(vWorld*13.) + .006*noise(vWorld*31.) + .0035*noise(vWorld*66.); }
        void surf(inout Surf s){
          // the colour the ground is painted with
          s.colour = vec3(.865,.885,.915)*(.97+.07*fbm(vWorld*4.));
          s.rough = .78;
          s.alpha = vFade;
        }`,
    },
    fading ? { transparent: true, depthWrite: false } : {},
  );
}

/** A dead foxtail: a stem that leans, two or three dry blades, and a bristly head that nods. */
export function foxtail(kit: Kit, height: number, lean: number, rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, what: number) => {
    const n = g.attributes.position.count;
    g.setAttribute('aWhat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(what), 1));
    if (!g.attributes.aRound) g.setAttribute('aRound', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    parts.push(g);
  };
  const path: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const a = lean * (0.25 + t * 0.9) + 0.9 * Math.pow(t, 6);
    const last = path[i - 1] ?? V(0, -0.1, 0);
    path.push(i ? V(last.x + (Math.sin(a) * height) / 8, last.y + (Math.cos(a) * height) / 8, last.z + rand.near(0, 0.05)) : last);
  }
  add(tube(path, { steps: kit.fine(26), sides: kit.fine(6, 3), radius: (t) => 0.026 * (1 - 0.55 * t) * (1 + 0.5 * Math.exp(-Math.pow((((t * 4) % 1) - 0.5) * 16, 2)) * (t < 0.7 ? 1 : 0)) }), 0);

  const end = path[8];
  const dir = end.clone().sub(path[7]).normalize();
  const long = height * 0.2 + 0.18;
  const bend = (t: number) => end.clone().addScaledVector(dir, long * t).add(V(0.12 * t * t, -0.26 * t * t * long, 0));
  add(tube([0, 0.25, 0.5, 0.75, 1].map(bend), { steps: kit.fine(12), sides: kit.fine(8, 4), caps: 0, radius: (t, a) => 0.075 * Math.pow(Math.sin(Math.PI * (0.08 + t * 0.87)), 0.55) * (1 + 0.16 * Math.sin(a * 5 + t * 60)) }), 1);

  for (let b = 0; b < 3; b++) {
    const root = path[2 + b * 2];
    const a = rand.next() * 6.28;
    const len = height * rand.range(0.22, 0.34);
    const pos: number[] = [];
    const idx: number[] = [];
    let [r, y, tilt] = [0, root.y, 0.5];
    const steps = kit.fine(7, 5);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const w = 0.045 * (1 - t) * (0.4 + Math.min(1, t * 5));
      const [dx, dz] = [Math.cos(a + t * 0.5), Math.sin(a + t * 0.5)];
      // folded along its rib, so that it never vanishes when it is seen edge on
      for (const e of [-1, 0, 1]) {
        const fold = 0.6 * w * Math.abs(e);
        const out = r - Math.cos(tilt) * fold;
        pos.push(root.x + dx * out + dz * w * e, y + Math.sin(tilt) * fold, root.z + dz * out - dx * w * e);
      }
      if (i) for (const q of [i * 3, i * 3 + 1]) idx.push(q - 3, q - 2, q, q - 2, q + 1, q);
      tilt += 2.94 / steps;
      r += (Math.sin(tilt) * len) / steps;
      y += (Math.cos(tilt) * len) / steps;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, 3);
  }

  const hair: number[] = [];
  const tint: number[] = [];
  // last, because their number depends on the quality, and with it all that is drawn by lot after them
  const bristles = kit.count(300);
  for (let i = 0; i < bristles; i++) {
    const t = rand.range(0.02, 1);
    const c = bend(t);
    const along = bend(Math.min(1, t + 0.05)).sub(bend(t - 0.05)).normalize();
    const out = V(rand.range(-1, 1), rand.range(-1, 1), rand.range(-1, 1)).cross(along).normalize();
    const root = c.clone().addScaledVector(out, 0.05);
    const tip = root.clone().addScaledVector(out, rand.range(0.1, 0.2)).addScaledVector(along, rand.range(0.06, 0.15));
    const w = out.clone().cross(along).multiplyScalar(0.0055 * Math.sqrt(300 / bristles));
    hair.push(...root.clone().add(w).toArray(), ...root.clone().sub(w).toArray(), ...tip.toArray());
    tint.push(i, 0, i, 0, i, 1);
  }
  const bristle = new THREE.BufferGeometry();
  bristle.setAttribute('position', new THREE.Float32BufferAttribute(hair, 3));
  bristle.setAttribute('aRound', new THREE.Float32BufferAttribute(tint, 2));
  bristle.setIndex(Array.from({ length: bristles * 3 }, (_, i) => i));
  bristle.computeVertexNormals();
  add(bristle, 2);
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

export function foxtailMaterial(kit: Kit) {
  return kit.surface(
    {
      name: 'foxtail',
      thin: 0.022,
      vertexPars: 'attribute float aWhat; attribute vec2 aRound; varying float vWhat; varying vec2 vRound;',
      vertex: 'vWhat = aWhat; vRound = aRound;',
      fragment: /* glsl */ `
        varying float vWhat; varying vec2 vRound;
        void surf(inout Surf s){
          float n = noise(vQ*8.), f = noise(vQ*vec3(50.,14.,50.));
          vec3 c = mix(${rgb('#8f6f43')}, ${rgb('#c7a56c')}, .6*n+.4*f);
          if(vWhat > .5 && vWhat < 1.5) c = mix(${rgb('#6e5233')}, ${rgb('#a98654')}, noise(vQ*46.));
          else if(vWhat > 1.5 && vWhat < 2.5) c = mix(${rgb('#a98452')}, ${rgb('#dcc08a')}, vRound.y);
          s.colour = c; s.rough = .75; s.through = c*.45;
        }`,
    },
    { side: THREE.DoubleSide },
  );
}

/** Prints of a sparrow that hopped past: two feet side by side, three toes forward and one back. */
export function sparrowTrack(kit: Kit, hops: number) {
  const plane = kit.keep(new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2));
  const m = kit.surface(
    {
      name: 'track',
      relief: true,
      decal: true,
      fragment: /* glsl */ `
        float toe(vec2 p, vec2 a, vec2 b, float w){ vec2 q = p-a, d = b-a; float h = clamp(dot(q,d)/dot(d,d), 0., 1.); return length(q-d*h)-w*(1.-.35*h); }
        float join(float a, float b){ float h = max(.05-abs(a-b), 0.)/.05; return min(a, b)-h*h*.0125; }
        float print(vec2 p){
          float d = join(join(toe(p, vec2(0.), vec2(.27,.0), .024), toe(p, vec2(0.), vec2(.20,.15), .021)), join(toe(p, vec2(0.), vec2(.20,-.14), .021), toe(p, vec2(0.), vec2(-.25,.02), .018)));
          return d + .026*(noise(vec3(p*13.,2.))-.5);
        }
        float relief(vec3 q){ float d = print(q.xz); return -.022*smoothstep(.052,-.03,d) + .003*exp(-pow((d-.06)/.03,2.)) + .003*noise(q*34.); }
        void surf(inout Surf s){
          float d = print(vQ.xz), deep = smoothstep(.022,-.015,d);
          s.colour = mix(vec3(.865,.885,.915), vec3(.66,.75,.88), .55*deep);
          s.rough = .78;
          s.alpha = smoothstep(.095,.01,d);
        }`,
    },
    { transparent: true, depthWrite: false },
  );
  const mesh = kit.keep(new THREE.InstancedMesh(plane, m, hops * 2));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
