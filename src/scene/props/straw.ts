import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rest, rgb, type Kit, type Rand } from './kit';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A length of wheat straw lying along x: a hollow stalk with a joint. `snap`: where it broke underfoot, and how far it turns there. */
export function straw(kit: Kit, length: number, o: { bend: number; snap?: [at: number, turn: number]; joint: number }, rand: Rand): THREE.BufferGeometry {
  const r = 0.021;
  const [broken, by] = o.snap ?? [2, 0];
  const path: THREE.Vector3[] = [];
  let turn = 0;
  let x = 0;
  let z = 0;
  const parts = 14;
  for (let i = 0; i <= parts; i++) {
    const t = i / parts;
    path.push(V(x, 0, z));
    turn += o.bend / parts + rand.near(0, 0.015);
    if (t < broken && t + 1 / parts >= broken) turn += by;
    x += (Math.cos(turn) * length) / parts;
    z += (Math.sin(turn) * length) / parts;
  }
  const g = tube(path, {
    steps: kit.fine(26),
    sides: kit.fine(8, 4),
    caps: 0.05,
    radius(t, a) {
      const joint = Math.exp(-Math.pow((t - o.joint) * length * 14, 2));
      // trodden flat at the break and towards one end
      const crushed = Math.exp(-Math.pow((t - broken) * length * 7, 2)) + 0.7 * Math.max(0, t - 0.86) * 7;
      const flat = 1 - 0.62 * Math.min(1, crushed) * Math.abs(Math.sin(a));
      return r * (1 - 0.25 * t + 0.34 * joint) * flat;
    },
  });
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, 0, -(b.min.z + b.max.z) / 2);
  return rest(g, 0.1);
}

/** `aKind`: seed, how weathered, place of the joint, how much dust. */
export function strawMaterial(kit: Kit, dust: string) {
  return kit.surface({
    name: 'straw',
    vertexPars: 'attribute vec2 aRound; attribute vec4 aKind; varying vec2 vRound; varying vec4 vKind;',
    vertex: 'vRound = aRound; vKind = aKind;',
    fragment: /* glsl */ `
      varying vec2 vRound; varying vec4 vKind;
      void surf(inout Surf s){
        float a = vRound.x, t = vRound.y, seed = vKind.x*40.;
        float fibre = noise(vec3(cos(a)*9., sin(a)*9., t*3.+seed)) * .6 + .4*noise(vec3(cos(a)*21., sin(a)*21., t*9.+seed));
        float patch_ = noise(vec3(t*6., seed, cos(a)));
        vec3 c = mix(${rgb('#ecd596')}, ${rgb('#d0ab62')}, fibre);
        c = mix(c, ${rgb('#a58d66')}, vKind.y*(.5+.6*patch_));
        c = mix(c, ${rgb('#6e5232')}, .5*smoothstep(.72,.86, patch_ + .2*vKind.y));
        float joint = (t-vKind.z)*34.;
        c = mix(c, ${rgb('#8d683a')}, .7*exp(-joint*joint));
        c = mix(c, c*vec3(.8,.72,.6), .5*smoothstep(.0,.2,t-vKind.z)*(1.-smoothstep(.2,.24,t-vKind.z)));
        float hollow = smoothstep(.0,.12, max(-t, t-1.));
        s.colour = mix(mix(c, ${rgb(dust)}, vKind.w*.5*smoothstep(.4,.7,patch_)), vec3(.03,.02,.01), hollow);
        s.rough = mix(.36, .7, vKind.y);
        s.open = 1.-.8*hollow;
      }`,
  });
}

/** A husk: a pointed boat with a keel, tip at +x. */
function husk(kit: Kit, length: number, wide: number, thick: number): THREE.BufferGeometry {
  const g = tube([V(0, 0, 0), V(length * 0.33, thick * 0.12, 0), V(length * 0.7, thick * 0.1, 0), V(length, 0, 0)], {
    steps: kit.fine(7, 4),
    sides: kit.fine(7, 4),
    radius: (t) => 0.004 + Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.75) * 0.5,
  });
  // squash the round section into the shape of a husk
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * thick, p.getZ(i) * wide);
  g.computeVertexNormals();
  return g;
}

/** An ear of bearded wheat dropped from somebody's load, lying along x. */
export function wheatEar(kit: Kit, rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const boat = husk(kit, 0.33, 0.135, 0.115);
  const kernels = 17;
  const long = 1.5;
  const spine = (t: number) => V(t * long, 0.02 * Math.sin(t * 3), 0.16 * t * t);
  const place = (g: THREE.BufferGeometry, at: THREE.Vector3, along: THREE.Vector3, roll: number, tone: number) => {
    const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), along.normalize());
    g.applyQuaternion(q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), roll)));
    g.translate(at.x, at.y, at.z);
    const n = g.attributes.position.count;
    g.setAttribute('aTone', new THREE.Float32BufferAttribute(new Float32Array(n).fill(tone), 1));
    parts.push(g);
  };
  const beard = (from: THREE.Vector3, along: THREE.Vector3, length: number, tone: number) => {
    const mid = from.clone().addScaledVector(along, length * 0.5).add(V(0, rand.near(0, 0.05), rand.near(0, 0.05)));
    const end = from.clone().addScaledVector(along, length).add(V(0, -0.05 + rand.near(0, 0.09), rand.near(0, 0.12)));
    place(tube([from, mid, end], { steps: kit.fine(5), sides: 3, radius: (t) => 0.0085 * (1 - 0.85 * t) }), V(0, 0, 0), V(1, 0, 0), 0, tone);
  };
  for (let i = 0; i < kernels; i++) {
    const t = i / (kernels - 1);
    const size = (0.72 + 0.42 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.92))) * rand.range(0.94, 1.06);
    const side = i % 2 ? 1 : -1;
    const at = spine(t);
    for (const [spread, lift] of [[0.5, 0.0], [0.2, 0.6], [0.24, -0.6]]) {
      const along = V(1, lift * 0.42 + rand.near(0, 0.05), side * spread + rand.near(0, 0.05));
      const root = at.clone().add(V(-0.02, lift * 0.05, side * 0.035));
      const tone = rand.next();
      place(boat.clone().scale(size, size, size), root, along.clone(), rand.near(0, 0.3), tone);
      if (rand.next() < 0.85) beard(root.clone().addScaledVector(along.clone().normalize(), 0.31 * size), along.clone().multiply(V(1, 0.55, 0.6)).normalize(), rand.range(0.55, 1) * (0.75 + 0.4 * t), tone);
    }
  }
  place(tube([V(-0.95, -0.03, -0.12), V(-0.5, 0, -0.03), V(0, 0, 0), V(long * 0.5, 0.02, 0.04), spine(1)], { steps: kit.fine(16), sides: kit.fine(7, 4), radius: (t) => 0.026 - 0.012 * t }), V(0, 0, 0), V(1, 0, 0), 0, 0.5);
  const g = mergeGeometries(parts)!;
  for (const p of [boat, ...parts]) p.dispose();
  g.translate(-0.4, 0, -0.05);
  return kit.keep(rest(g, 0.3));
}

export function wheatMaterial(kit: Kit) {
  return kit.surface({
    name: 'wheat',
    vertexPars: 'attribute vec2 aRound; attribute float aTone; varying vec2 vRound; varying float vTone;',
    vertex: 'vRound = aRound; vTone = aTone;',
    fragment: /* glsl */ `
      varying vec2 vRound; varying float vTone;
      void surf(inout Surf s){
        float nerve = .5+.5*cos(vRound.x*9.), n = fbm(vQ*9.), f = noise(vec3(vRound.x*9., vRound.y*22., vTone*30.));
        vec3 c = mix(${rgb('#e2c27c')}, ${rgb('#bf9448')}, .55*vTone + .5*n);
        c = mix(c, ${rgb('#f0dba4')}, .3*nerve*smoothstep(.1,.5,vRound.y));
        c = mix(c, ${rgb('#8d6430')}, .55*smoothstep(.22,.0,vRound.y) + .3*smoothstep(.85,1.,vRound.y));
        s.colour = c*(.88+.22*f);
        s.rough = .5;
        s.open = .55+.45*smoothstep(.05,.45,vRound.y);
      }`,
  });
}

/** A clump of grass that dried where it stood: blades arching out of one root. */
export function tuft(kit: Kit, blades: number, height: number, rand: Rand): THREE.BufferGeometry {
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const steps = kit.fine(4);
  // a shallow gutter along the middle catches the light on one side
  const across = kit.light ? [-1, 1] : [-1, 0, 1];
  const many = kit.count(blades);
  const broad = Math.sqrt(blades / many);
  for (let b = 0; b < many; b++) {
    const a = rand.next() * Math.PI * 2;
    const root = Math.sqrt(rand.next()) * 0.22 * height;
    const h = height * rand.range(0.45, 1);
    const lean = rand.range(0.15, 0.7);
    const droop = rand.range(0.3, 2.1);
    const kink = rand.next() < 0.3 ? rand.range(0.35, 0.7) : 2;
    const w = rand.range(0.014, 0.03) * (0.6 + 0.4 * height) * broad;
    const tone = rand.next();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    let r = root;
    let y = 0;
    let tilt = lean * 0.5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const half = w * (1 - t * t * 0.96);
      for (const e of across) {
        const low = e ? 0 : half;
        pos.push(dx * (r + low * 0.5) + dz * e * half, y - low * 0.35, dz * (r + low * 0.5) - dx * e * half);
        at.push(t, e, tone);
      }
      if (i) {
        const n = across.length;
        const q = pos.length / 3 - n;
        for (let k = 0; k < n - 1; k++) index.push(q - n + k, q - n + 1 + k, q + k, q - n + 1 + k, q + 1 + k, q + k);
      }
      tilt += (droop * t * 1.6) / steps + (t < kink && t + 1 / steps >= kink ? 1.1 : 0);
      r += (Math.sin(tilt) * h) / steps;
      y = Math.max(0.01, y + (Math.cos(tilt) * h) / steps);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return kit.keep(g);
}

/** `aKind`: seed, how green it still is near the root. */
export function grassMaterial(kit: Kit, name: string, o: { dry: string; pale: string; green: string }) {
  return kit.surface(
    {
      name: `grass-${name}`,
      thin: 0.022,
      vertexPars: 'attribute vec3 aBlade; attribute vec4 aKind; varying vec3 vBlade; varying vec4 vKind;',
      vertex: 'vBlade = aBlade; vKind = aKind;',
      fragment: /* glsl */ `
        varying vec3 vBlade; varying vec4 vKind;
        void surf(inout Surf s){
          float n = noise(vec3(vBlade.x*7., vBlade.z*40., vKind.x*20.));
          vec3 c = mix(${rgb(o.dry)}, ${rgb(o.pale)}, .55*vBlade.z + .45*n);
          c = mix(c, ${rgb(o.green)}, vKind.y*smoothstep(.75,.1,vBlade.x)*step(.35,vBlade.z));
          c *= mix(.45, 1.05, smoothstep(.0,.45,vBlade.x));
          s.colour = c*(1.-.18*(1.-abs(vBlade.y)));
          s.rough = .7;
          s.through = c*.6;
          s.open = mix(.35, 1., smoothstep(0.,.5,vBlade.x));
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
