import * as THREE from 'three';
import { Rand, type Kit } from './kit';
import { field } from './layout';
import { join, lathe, net, part } from './net';
import { huskMaterial, peanutMaterial, peanutShells, sunflowerHusks } from './nuts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const DISH: [number, number][] = [
  [0, 0.05], [0.42, 0.045], [0.44, 0], [0.44, 0], [0.5, 0], [0.5, 0], [0.52, 0.055], [0.74, 0.12], [0.92, 0.23], [1, 0.335], [1.012, 0.352],
  [1.004, 0.366], [0.985, 0.36], [0.9, 0.262], [0.72, 0.162], [0.5, 0.112], [0, 0.1],
];
const CUP: [number, number][] = [
  [0, 0.03], [0.15, 0.028], [0.155, 0], [0.155, 0], [0.18, 0], [0.18, 0], [0.19, 0.04], [0.27, 0.13], [0.31, 0.28], [0.33, 0.4], [0.334, 0.41],
  [0.326, 0.417], [0.316, 0.4], [0.295, 0.28], [0.25, 0.15], [0.16, 0.085], [0, 0.075],
];
interface Fruit { x: number; z: number; size: number; tip: number; turn: number; leaf: boolean }
interface Bit { x: number; z: number; turn: number }
/** What lies together: whole nuts, the shells of eaten ones, how many husks and where, and tangerines. */
interface Lot { nuts: Bit[]; shells: Bit[]; husks: { x: number; z: number; many: number }; fruit: Fruit[] }
/** Round the dish, which stands at the origin. */
const BY_DISH: Lot = {
  nuts: [{ x: -1.42, z: 0.42, turn: 2 }],
  shells: [{ x: -1.5, z: 0.86, turn: 0.2 }, { x: -2.1, z: 0.62, turn: 4.1 }, { x: 0.86, z: 0.9, turn: 3.3 }],
  husks: { x: -1.6, z: 0.55, many: 11 },
  fruit: [{ x: 1.38, z: -0.5, size: 0.41, tip: 0.6, turn: 4, leaf: false }],
};
/** And round a cup, close to the board. */
const BY_CUP: Lot = {
  nuts: [{ x: 1.42, z: 0.06, turn: 0.5 }],
  shells: [{ x: 1.3, z: 0.24, turn: 2.6 }, { x: 2.02, z: -0.2, turn: 1.2 }, { x: 2, z: 0.18, turn: 5.3 }],
  husks: { x: 1.65, z: 0.1, many: 14 },
  fruit: [{ x: -0.06, z: 0, size: 0.43, tip: 0.35, turn: 0.4, leaf: true }, { x: 0.76, z: -0.14, size: 0.4, tip: -1.15, turn: 2.1, leaf: false }],
};
const CUP_AT = V(-1.02, 0, 0.08);

/** Gives a copy of a shape from `nuts` the four numbers that its material reads. */
function kind(g: THREE.BufferGeometry, k: [number, number, number, number]) {
  const n = g.attributes.position.count;
  return g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => k[i % 4]), 4));
}

/** A nut or a seed that has not been opened: `line` is its radius along it. */
function whole(long: number, line: (t: number) => number, flat: number, [rows, sides]: [number, number]) {
  const g = net(rows, sides, (u, v, p) => {
    const t = 0.5 - 0.5 * Math.cos(Math.PI * v);
    const [r, a] = [line(t), u * Math.PI * 2];
    p.set((t - 0.5) * long, Math.sin(a) * r * flat, Math.cos(a) * r);
  }, true);
  const { aRound } = g.attributes;
  const at = new Float32Array(aRound.count * 3);
  for (let i = 0; i < aRound.count; i++) at.set([aRound.getX(i), 0.5 - 0.5 * Math.cos(Math.PI * aRound.getY(i)), 0], i * 3);
  g.deleteAttribute('aRound');
  return g.setAttribute('aShell', new THREE.BufferAttribute(at, 3));
}

const nut = (t: number) => 0.158 * Math.pow(Math.sin(Math.PI * t), 0.46) * (1 - 0.24 * Math.exp(-(((t - 0.49) / 0.13) ** 2))) * (1 + 0.1 * (t - 0.5));
const seed = (t: number) => 0.07 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.75);

/** How high the seeds are heaped at a spot on the dish. */
const heaped = (x: number, z: number) => 0.14 + 0.26 * Math.max(0, 1 - (x * x + z * z) / 0.62) * (0.8 + 0.4 * field(x * 2 + 5, z * 2)) + 0.9 * Math.max(0, Math.hypot(x, z) - 0.5) ** 2;

function china(kit: Kit) {
  const cup = [part(lathe(CUP, kit.fine(40, 18)).translate(CUP_AT.x, 0, CUP_AT.z), 1), part(new THREE.CircleGeometry(0.303, kit.fine(36, 16)).rotateX(-Math.PI / 2).translate(CUP_AT.x, 0.32, CUP_AT.z), 2)];
  const glaze = kit.surface({
    name: 'china',
    vertexPars: 'attribute vec4 aWhat; varying vec4 vWhat;',
    vertex: 'vWhat = aWhat;',
    fragment: /* glsl */ `
      varying vec4 vWhat;
      float ringAt(float d, float w, float a, float k){ return smoothstep(w, w*.35, abs(d+.006*noise(vec3(cos(a)*2., sin(a)*2., k))-.003))*(.55+.6*noise(vec3(cos(a)*5., sin(a)*5., k+4.))); }
      void surf(inout Surf s){
        bool cup = vWhat.x > .5;
        vec3 q = cup ? vQ-vec3(${CUP_AT.x.toFixed(2)}, 0., ${CUP_AT.z.toFixed(2)}) : vQ;
        float r = length(q.xz), a = atan(q.z, q.x), n = fbm(vQ*2.4), f = noise(vQ*40.);
        if(vWhat.x > 1.5){
          // warm rice wine, cloudy, with a few osmanthus flowers in it
          vec2 c = floor(q.xz*17.); vec2 at = hash22(c);
          float bloom = step(.80, hash2(c+5.))*smoothstep(.30, .16, length(fract(q.xz*17.)-.3-.4*at));
          s.colour = mix(mix(vec3(.50,.47,.38), vec3(.36,.33,.26), smoothstep(.18, .30, r)), vec3(.60,.33,.03), bloom); s.rough = .05; return;
        }
        // coarse kitchen china, grey under its glaze, with two rings drawn round the rim by a quick hand
        vec3 c = mix(vec3(.70,.70,.65), vec3(.60,.61,.57), n);
        float blue = cup ? ringAt(q.y-.345, .022, a, 2.) : ringAt(r-.935, .030, a, 1.)+.8*ringAt(r-.855, .012, a, 6.);
        c *= exp(-blue*vec3(2.6,1.8,.7));
        float lip = cup ? smoothstep(.400, .414, q.y) : smoothstep(.350, .364, q.y);
        c = mix(c, vec3(.27,.17,.10), .75*lip*(.5+.7*f));
        float bare = step(q.y, .05)*step(cup ? .14 : .42, r)*(1.-step(cup ? .2 : .515, r));
        c = mix(c, vec3(.30,.22,.16), bare);
        s.colour = c; s.rough = mix(.12+.10*n, .9, bare);
        s.open = mix(.55, 1., smoothstep(0., .25, q.y));
      }`,
  });
  return { dish: kit.mesh(kit.keep(part(lathe(DISH, kit.fine(72, 30)), 0)), glaze), cup: kit.mesh(kit.keep(join(cup)), glaze) };
}

/** Peanuts and their shells. So many as are `onDish` lie at one side of the seeds, where hands reach in. */
function nuts(kit: Kit, r: Rand, material: THREE.Material, { nuts, shells }: Lot, onDish: number) {
  const parts: THREE.BufferGeometry[] = [];
  const own = () => [r.next(), r.next(), 0, 0] as [number, number, number, number];
  const one = whole(0.74, nut, 0.94, [kit.fine(18, 9), kit.fine(18, 8)]);
  const lie: { x: number; z: number }[] = [];
  for (let tries = 0; lie.length < onDish && tries < 400; tries++) {
    const [a, d] = [2.5 + r.near(0, 1.7), 0.1 + 0.6 * Math.sqrt(r.next())];
    const p = { x: Math.cos(a) * d, z: Math.sin(a) * d };
    if (lie.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.25)) continue;
    lie.push(p);
    parts.push(kind(one.clone().rotateZ(r.near(0, 0.3)).rotateY(r.next() * 6.28).scale(0.9, 0.9, 0.9).translate(p.x, heaped(p.x, p.z) + 0.1 + 0.05 * (lie.length % 3), p.z), own()));
  }
  for (const { x, z, turn } of nuts) parts.push(kind(one.clone().rotateY(turn).translate(x, 0.13, z), own()));
  one.dispose();
  const broken = peanutShells(kit);
  const halves = broken.slice(0, Math.min(4, broken.length));
  shells.forEach(({ x, z, turn }, i) => parts.push(kind(halves[(i + nuts.length) % halves.length].clone().rotateY(turn).translate(x, 0.003, z), own())));
  for (const g of broken) g.dispose();
  return kit.mesh(kit.keep(join(parts)), material);
}

/** Sunflower seeds on the dish, and the husks of those that have been cracked. */
function seeds(kit: Kit, r: Rand, material: THREE.Material, { husks: { x, z, many } }: Lot, full: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const own = () => [r.next(), 0, 0, 0] as [number, number, number, number];
  if (full) {
    const one = whole(0.3, seed, 0.6, [kit.fine(7, 4), kit.fine(9, 5)]);
    const [m, e, at] = [new THREE.Matrix4(), new THREE.Euler(), V(0, 0, 0)];
    const all = kit.fine(300, 130);
    for (let i = 0; i < all; i++) {
      const [a, d] = [r.next() * 6.28, 0.8 * Math.sqrt(r.next())];
      at.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      at.y = heaped(at.x, at.z) + 0.03 * r.next();
      m.makeRotationFromEuler(e.set(r.near(0, 0.5), r.next() * 6.28, r.near(0, 0.4))).scale(V(1, 1, 1).multiplyScalar(300 / all > 1.5 ? 1.25 : 1)).setPosition(at);
      parts.push(kind(one.clone().applyMatrix4(m), own()));
    }
    one.dispose();
    // what lies under the uppermost ones
    const under = net(kit.fine(6, 4), kit.fine(30, 14), (u, v, p) => {
      const [d, a] = [0.8 * (1 - v), u * Math.PI * 2];
      p.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      p.y = heaped(p.x, p.z) - 0.02;
    }, true);
    under.deleteAttribute('aRound');
    parts.push(kind(under.setAttribute('aShell', new THREE.BufferAttribute(new Float32Array(under.attributes.position.count * 3).fill(0.4), 3)), [0, 1, 0, 0]));
  }
  const halves = sunflowerHusks(kit);
  for (let i = 0; i < many; i++) parts.push(kind(halves[i % halves.length].clone().rotateY(r.next() * 6.28).translate(x + r.near(0, 0.95), 0.002, z + r.near(0, 0.4)), own()));
  for (const g of halves) g.dispose();
  const mesh = kit.mesh(kit.keep(join(parts)), material);
  mesh.castShadow = false;
  return mesh;
}

function tangerines(kit: Kit, r: Rand, material: THREE.Material, { fruit }: Lot) {
  const parts: THREE.BufferGeometry[] = [];
  for (const f of fruit) {
    const seedling = r.next() * 30;
    const skin = net(kit.fine(24, 12), kit.fine(36, 16), (u, v, p) => {
      const [t, a] = [v * Math.PI, u * Math.PI * 2];
      // flat at both ends, puffed up a little round the stalk, and lumpy as loose peel is
      const rad = f.size * (1 - 0.1 * Math.cos(2 * t) - 0.12 * Math.exp(-(((Math.PI - t) / 0.24) ** 2)) + 0.045 * Math.sin(t) * (field(Math.cos(a) * 1.6 + seedling, Math.sin(a) * 1.6 + t) - 0.5));
      p.set(Math.sin(t) * Math.cos(a) * rad, -Math.cos(t) * rad * 0.94, Math.sin(t) * Math.sin(a) * rad);
    }, true);
    const pieces = [part(skin, 0, r.next())];
    const top = f.size * 0.75;
    pieces.push(part(lathe([[0.055, top - 0.01], [0.06, top + 0.012], [0.022, top + 0.02], [0.016, top + (f.leaf ? 0.12 : 0.03)], [0, top + (f.leaf ? 0.12 : 0.03)]], kit.fine(8, 5)), 1));
    if (f.leaf) pieces.push(part(net(kit.fine(12, 6), kit.fine(6, 4), (u, v, p) => {
      const [k, w] = [2 * u - 1, 0.17 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.85)), 0.8)];
      p.set(0.02 + 0.62 * v, top + 0.07 + 0.1 * Math.sin(v * 2.6) - 0.14 * v * v + 0.05 * k * k * w * 6, k * w);
    }).rotateY(1), 2));
    for (const g of pieces) parts.push(g.rotateX(f.tip).rotateY(f.turn).translate(f.x, f.size * 0.86, f.z));
  }
  return kit.mesh(kit.keep(join(parts)), material);
}

const peel = (kit: Kit) =>
  kit.surface({
    name: 'tangerine',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec4 aWhat; varying vec4 vWhat;',
    vertex: 'vWhat = aWhat;',
    fragment: /* glsl */ `
      varying vec4 vWhat;
      // pits of oil in the peel
      float pits(vec3 q){ vec3 p = q*30., c = floor(p); float d = 9.; for(int i=0;i<8;i++){ vec3 o = vec3(i&1, (i>>1)&1, i>>2), k = c+o; d = min(d, length(p-k-.5*vec3(hash3(k), hash3(k+7.), hash3(k+13.)))); } return smoothstep(.55, .0, d); }
      float relief(vec3 q){ return vWhat.x < .5 ? .010*noise(q*7.)-.0035*pits(q)*seen(30.*length(fwidth(q))) : .003*noise(q*40.); }
      void surf(inout Surf s){
        float v = vWhat.z, n = fbm(vQ*3.), f = noise(vQ*33.);
        if(vWhat.x < .5){
          vec3 c = mix(vec3(.58,.135,.010), vec3(.70,.215,.020), n);
          c = mix(c, vec3(.52,.33,.05), .5*smoothstep(.86,.99,v)*(.5+n));
          c = mix(c, vec3(.22,.12,.05), .5*smoothstep(.72,.80,noise(vQ*vec3(9.,15.,9.)+vWhat.w*20.))*smoothstep(.5,.65,noise(vQ*3.+4.)));
          s.colour = c*(.94+.12*f); s.rough = .42; s.glow = vec3(.30,.07,.004)*.10;
        } else if(vWhat.x < 1.5){ s.colour = mix(vec3(.13,.15,.05), vec3(.24,.22,.09), f); s.rough = .8; }
        else {
          float k = abs(vWhat.y/3.141593-1.), rib = smoothstep(.10,.02,k)+.5*smoothstep(.12,.0,abs(fract(v*6.+k*1.3)-.5)-.38);
          s.colour = mix(vec3(.045,.105,.022), vec3(.12,.19,.05), .6*rib+.3*n); s.rough = .38;
        }
      }`,
  }, { side: THREE.DoubleSide });

/** Some of it, and where that touches the ground: x, z, half the width and the strength of the dark patch. */
interface Treats {
  object: THREE.Group;
  feet: number[][];
}

/**
 * What stands ready for whoever drops in: a dish of sunflower seeds and peanuts, and, nearer, a small cup and tangerines.
 * The shells beside the cup are by themselves, for they are low and show where there is no room for the cup.
 */
export function treats(kit: Kit): { dish: Treats; shells: Treats; cup: Treats } {
  const r = new Rand(419);
  const { dish, cup } = china(kit);
  const [nut, husk, skin] = [peanutMaterial(kit), huskMaterial(kit), peel(kit)];
  const bits = (lot: Lot, onDish: number) => [nuts(kit, r, nut, lot, onDish), seeds(kit, r, husk, lot, onDish > 0)];
  const group = (lot: Lot, more: THREE.Mesh[], foot: number[]) => ({
    object: new THREE.Group().add(...more, tangerines(kit, r, skin, lot)),
    feet: [foot, ...lot.fruit.map((f) => [f.x, f.z, f.size * 0.85, 0.7])],
  });
  return {
    dish: group(BY_DISH, [dish, ...bits(BY_DISH, 11)], [0, 0, 0.78, 0.75]),
    shells: { object: new THREE.Group().add(...bits(BY_CUP, 0)), feet: [] },
    cup: group(BY_CUP, [cup], [CUP_AT.x, CUP_AT.z, 0.32, 0.65]),
  };
}
