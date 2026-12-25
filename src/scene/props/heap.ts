import * as THREE from 'three';
import { Rand, type Kit } from './kit';
import { field } from './layout';
import { join, lathe, net, part } from './net';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

enum Of { Snow, Cane, Fruit, Sugar }

/** Where the stick ends from which the lantern hangs. */
export const TIP = V(2.02, 2.2, 0);

/** Hawthorn fruit on a sliver of bamboo, dipped into boiling sugar. It stands on the origin. */
function skewer(kit: Kit, r: Rand, fruits: number): THREE.BufferGeometry[] {
  const parts = [part(lathe([[0.02, 0], [0.024, 0.1], [0.024, 2.86], [0.006, 2.95]], kit.fine(8, 5)), Of.Cane, r.next())];
  let y = 2.78;
  for (let i = 0; i < fruits; i++) {
    const size = r.range(0.172, 0.2) * (1 + 0.012 * i);
    y -= size * 0.93;
    const g = net(kit.fine(16), kit.fine(22), (u, v, p) => {
      const [t, a] = [v * Math.PI, u * Math.PI * 2];
      // hollow round the stalk and where the flower was, and never quite round
      const rad = size * (1 - 0.2 * Math.exp(-((t / 0.32) ** 2)) - 0.16 * Math.exp(-(((Math.PI - t) / 0.3) ** 2))) * (1 + 0.025 * Math.cos(5 * a) * Math.sin(t));
      p.set(Math.sin(t) * Math.cos(a) * rad * 1.03, -Math.cos(t) * rad * 0.95, Math.sin(t) * Math.sin(a) * rad * 1.03);
    }, true);
    parts.push(part(g.rotateX(r.near(1.35, 0.5)).rotateY(r.next() * 6.28).translate(r.near(0, 0.012), y, r.near(0, 0.012)), Of.Fruit, r.next()));
    y -= size * 0.9;
  }
  // The sugar runs out into a thin sheet at the top, where it was struck on the oiled board.
  const turn = r.next() * 6.28;
  parts.push(part(net(kit.fine(8, 3), kit.fine(8, 3), (u, v, p) => {
    const w = 0.15 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88))) * (1 + 0.3 * field(v * 6, 3));
    p.set((u - 0.5) * 2 * w + 0.03 * v, 2.62 + v * 0.42, 0.02 * Math.sin(u * 5 + v * 4));
  }).rotateY(turn), Of.Sugar));
  return parts;
}

/** Snow that has been swept together. Children have stuck into it what they had in their hands: a stick for a lantern, and candied haws. */
export function heap(kit: Kit): THREE.Mesh {
  const r = new Rand(223);
  const [wide, high] = [1.36, 0.5];
  const parts = [
    part(net(kit.fine(24), kit.fine(60), (u, v, p) => {
      const a = u * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const d = wide * v * (0.8 + 0.42 * field(c * 1.3 + 7, s * 1.3 + 3));
      const [x, z] = [c * d, s * d * 0.86];
      const lumps = 0.16 * (field(x * 3.1 + 4, z * 3.1) - 0.5) + 0.07 * (field(x * 8 + 1, z * 8 + 5) - 0.5);
      p.set(x, high * (1 - v * v) ** 2 * (0.78 + 0.5 * field(x * 1.4, z * 1.4 + 9)) + lumps * (1 - v ** 3) - 0.09 * v ** 4, z);
    }, true), Of.Snow),
  ];
  // Clods that rolled off the broom.
  for (let i = 0; i < 20; i++) {
    const [a, d, size] = [r.next() * 6.28, r.range(0.7, 1.75), 0.035 + 0.1 * r.next() ** 2];
    const seed = r.next() * 40;
    parts.push(part(net(kit.fine(9), kit.fine(12), (u, v, p) => {
      const [t, b] = [v * Math.PI, u * Math.PI * 2];
      const rad = size * (0.5 + field(Math.cos(b) * 1.3 + seed, Math.sin(b) * 1.3 + t * 1.2));
      p.set(Math.sin(t) * Math.cos(b) * rad * 1.25, -Math.cos(t) * rad * 0.66, Math.sin(t) * Math.sin(b) * rad);
    }, true).translate(Math.cos(a) * d, size * 0.4 - 0.05, Math.sin(a) * d * 0.86), Of.Snow));
  }

  const cane = tube([V(-0.06, -0.12, 0.02), V(0.14, 0.42, 0.01), V(0.5, 1.12, 0), V(1.02, 1.74, 0.01), V(1.6, 2.1, 0), TIP.clone().add(V(0.09, 0.02, 0))], {
    steps: kit.fine(56, 24),
    sides: kit.fine(10, 5),
    caps: 0.01,
    // the knots of the bamboo
    radius: (t) => (0.046 - 0.02 * t) * (1 + 0.2 * Math.exp(-(((((t * 7) % 1) - 0.5) * 14) ** 2))),
  });
  parts.push(part(cane, Of.Cane, 0.5));

  const up = V(0, 1, 0);
  const q = new THREE.Quaternion();
  for (const [x, z, dx, dz, fruits] of [[-0.3, 0.26, -0.6, 0.34, 6], [-0.36, -0.14, -0.26, -0.12, 5]]) {
    q.setFromUnitVectors(up, V(dx, 1, dz).normalize());
    for (const g of skewer(kit, r, fruits)) parts.push(g.applyQuaternion(q).translate(x, -0.18, z));
  }

  return kit.mesh(kit.keep(join(parts)), kit.surface({
    name: 'heap',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec4 aWhat; varying vec4 vWhat;',
    vertex: 'vWhat = aWhat;',
    fragment: /* glsl */ `
      varying vec4 vWhat;
      float relief(vec3 q){
        if(vWhat.x < .5) return .022*noise(q*8.)+.014*noise(q*19.)+.008*noise(q*43.);
        if(vWhat.x < 1.5) return .0015*noise(vec3(vWhat.y*9., vWhat.z*14., 1.));
        return .006*noise(q*9.)+.0014*noise(q*31.);
      }
      void surf(inout Surf s){
        float n = fbm(vQ*2.6), f = noise(vQ*37.);
        if(vWhat.x < .5){
          s.colour = vec3(.72,.765,.84)*(.86+.2*n+.1*f);
          // swept up with the dirt of the yard, and with paper
          s.colour = mix(s.colour, vec3(.33,.30,.27), .55*smoothstep(.56,.80,fbm(vQ*5.+3.))*smoothstep(.45,.0,vQ.y));
          vec3 q = vQ*7., c = floor(q); float h = hash3(c);
          float scrap = step(.90, h)*smoothstep(.02, .0, max(abs(dot(q-c-.5, normalize(vec3(h*7.-6.5, .4, .3)))) - .10, length(q-c-.5)-.34));
          s.colour = mix(s.colour, vec3(.45,.03,.022), scrap);
          s.rough = .76; s.open = .72+.28*smoothstep(-.05,.25,vQ.y);
        } else if(vWhat.x < 1.5){
          float knot = exp(-pow((fract(vWhat.z*7.)-.5)*16., 2.));
          s.colour = mix(vec3(.42,.27,.115), vec3(.60,.43,.21), noise(vec3(vWhat.y*6., vWhat.z*22., vWhat.w*9.)))*(1.-.35*knot*step(.45, vWhat.w));
          s.rough = .5;
        } else if(vWhat.x < 2.5){
          // pale specks under a clear coat, and the dry star where the flower was
          vec3 q = vQ*24., c = floor(q); float h = hash3(c+vWhat.w*50.);
          float speck = step(.62, h)*smoothstep(.20, .10, length(q-c-.5));
          s.colour = mix(vec3(.36,.008,.008), vec3(.52,.035,.018), noise(vQ*5.+vWhat.w*20.));
          s.colour = mix(s.colour, vec3(.62,.34,.20), .5*speck);
          float star = smoothstep(.905+.03*sin(vWhat.y*5.), .945, vWhat.z);
          s.colour = mix(s.colour, vec3(.07,.035,.02), star);
          s.rough = .07+.10*n;
          s.glow = vec3(.16,.006,.003)*(1.-star)*.25;
        } else {
          s.colour = vec3(.62,.36,.12)*(.8+.4*n); s.rough = .08; s.glow = vec3(.30,.15,.04)*.18;
        }
      }`,
  }, { side: THREE.DoubleSide }));
}
