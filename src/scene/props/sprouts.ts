import * as THREE from 'three';
import { ORDER, rgb, type Kit, type Rand } from './kit';
import { SHORELINE } from './river';

/** How the wind bends whatever is rooted in the shallows. `aSprout`: how far up its stalk, across a blade, which one, and 0 green … 1 last year's. */
const SWAY = /* glsl */ `
attribute vec4 aSprout; uniform float uTime;
vec3 bent(vec3 p) {
  float h = p.y * p.y * .010, w = uTime * 1.1 + aSprout.z * 9.;
  return p + h * vec3(sin(w) + .5 * sin(w * 2.3 + 1.), 0., .5 * cos(w * .8));
}
`;

/** Young reeds with a few of last year's stalks among them, all from one root. `grown` is 1 for those that came up first. */
export function sprouts(kit: Kit, many: number, spread: number, grown: number, rand: Rand): THREE.BufferGeometry {
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  /** a strip that follows a path, with a shallow gutter along its middle */
  const strip = (path: THREE.Vector3[], side: THREE.Vector3, half: (t: number) => number, gutter: number, from: number, to: number, id: number, old: number) => {
    path.forEach((p, i) => {
      const t = i / (path.length - 1);
      for (const e of [-1, 0, 1]) {
        const w = half(t) * e;
        pos.push(p.x + side.x * w, p.y + side.y * w - (e ? 0 : gutter * half(t)), p.z + side.z * w);
        at.push(from + (to - from) * t, e, id, old);
      }
      if (!i) return;
      const q = pos.length / 3 - 3;
      for (const k of [0, 1]) index.push(q - 3 + k, q - 2 + k, q + k, q - 2 + k, q + 1 + k, q + k);
    });
  };
  for (let i = 0; i < many; i++) {
    const old = rand.next() < 0.22 ? 1 : 0;
    const [a, r] = [rand.next() * 6.283, Math.sqrt(rand.next()) * spread];
    const root = new THREE.Vector3(Math.cos(a) * r * 1.5, -0.05, Math.sin(a) * r * 0.75);
    const high = grown * (old ? rand.range(0.9, 2.4) : rand.range(1.5, 3.7) * (1 - 0.35 * (r / spread)));
    const lean = new THREE.Vector3(rand.near(0.03, 0.2), 1, rand.near(0.02, 0.16));
    const id = rand.next();
    const spot = (t: number) => root.clone().addScaledVector(lean, high * t).add(new THREE.Vector3(0.10 * high * t * t * (id - 0.4), 0, 0));
    const thick = old ? 0.034 : 0.044;
    const steps = kit.fine(6, 3);
    const stalk = Array.from({ length: steps + 1 }, (_, k) => spot(k / steps));
    // two strips that cross pass for something round at this distance
    for (const side of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) strip(stalk, side, (t) => thick * (old ? 1 : 1 - 0.72 * t), 0, 0, 1, id, old);
    if (old) continue;
    const leaves = 3 + Math.floor(rand.next() * 3);
    let turn = rand.next() * 6.283;
    for (let k = 0; k < leaves; k++) {
      const from = 0.26 + (0.72 * k) / leaves;
      turn += Math.PI + rand.near(0, 0.7);
      const out = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
      const long = high * rand.range(0.3, 0.46) * (1.05 - 0.5 * from);
      const droop = rand.range(0.5, 1.5);
      const blade: THREE.Vector3[] = [];
      const p = spot(from);
      let tilt = rand.range(0.22, 0.5);
      const parts = kit.fine(6, 3);
      for (let j = 0; j <= parts; j++) {
        blade.push(p.clone());
        p.addScaledVector(out, (Math.sin(tilt) * long) / parts).addScaledVector(up, (Math.cos(tilt) * long) / parts);
        tilt += (droop * (j / parts)) / parts * 1.8;
      }
      strip(blade, new THREE.Vector3(-out.z, 0, out.x), (t) => 0.062 * (0.35 + 2.4 * t * (1 - t) + 0.3 * (1 - t)) * (1 - t ** 6), 0.5, from, Math.min(1, from + 0.3), id, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSprout', new THREE.Float32BufferAttribute(at, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return kit.keep(g);
}

export function sproutMaterial(kit: Kit, uTime: THREE.IUniform<number>) {
  return kit.surface(
    {
      name: 'sprouts',
      thin: 0.03,
      uniforms: { uTime },
      vertexPars: `${SWAY} varying vec4 vSprout;`,
      vertex: 'vSprout = aSprout; transformed = bent(transformed);',
      fragment: /* glsl */ `
        varying vec4 vSprout;
        void surf(inout Surf s){
          float n = noise(vec3(vQ.y*5., vSprout.z*50., vSprout.y*2.)), vein = noise(vec3(vSprout.y*9., vQ.y*.8, vSprout.z*30.));
          vec3 c = mix(${rgb('#567430')}, ${rgb('#9db258')}, clamp(.15+.55*vSprout.x+.35*(n-.5), 0., 1.));
          c = mix(c, ${rgb('#8b5d4c')}, .55*smoothstep(.26,.02,vSprout.x)*step(.3,vSprout.z));      // the sheaths are red near the root
          float joint = abs(fract(vQ.y*1.35+vSprout.z)-.5);
          vec3 straw = mix(${rgb('#b9a67c')}, ${rgb('#8f7c5a')}, n);
          straw = mix(straw, ${rgb('#5e4c36')}, .6*smoothstep(.04,.0,joint));
          s.colour = mix(c, straw, vSprout.w)*(.85+.25*vein)*(1.-.15*(1.-abs(vSprout.y)));
          s.colour *= mix(.55, 1., smoothstep(-.02,.5,vQ.y));
          s.rough = .55;
          s.through = s.colour*mix(.45, .15, vSprout.w);
          s.open = mix(.45, 1., smoothstep(.0,1.,vQ.y));
        }`,
    },
    { side: THREE.DoubleSide },
  );
}

/**
 * What the water shows of them. The image of a point in a level mirror lies where the line from the eye to
 * the same point below the mirror comes through it, so the blades are laid flat on the water there.
 * `uEdge` is where the water lies at rest: dry sand mirrors nothing.
 */
export function mirrored(kit: Kit, uTime: THREE.IUniform<number>, uEdge: THREE.IUniform<number>) {
  return kit.keep(
    new THREE.ShaderMaterial({
      uniforms: { uTime, uEdge },
      vertexShader: /* glsl */ `
        ${SWAY} varying float vHigh; varying vec2 vAt;
        void main() {
          vec3 w = (modelMatrix * vec4(bent(position), 1.)).xyz;
          vHigh = max(w.y, 0.);
          vec3 at = cameraPosition + (vec3(w.x, -vHigh, w.z) - cameraPosition) * (cameraPosition.y / (cameraPosition.y + vHigh));
          at.x += .045 * min(vHigh, 1.5) * (sin(at.z * 3.1 + uTime * 1.6) + .5 * sin(at.z * 5.7 - uTime * 2.3 + at.x));
          vAt = at.xz;
          vec4 e = viewMatrix * vec4(at.x, 0., at.z, 1.), nearer = projectionMatrix * vec4(e.xyz - normalize(e.xyz) * .7, 1.);
          gl_Position = projectionMatrix * e;
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uEdge; varying float vHigh; varying vec2 vAt;
        ${SHORELINE}
        void main() {
          float dark = .30 * smoothstep(3.2, .1, vHigh) * smoothstep(.0, -.55, vAt.y - uEdge - shoreline(vAt.x));
          gl_FragColor = vec4(.030, .040, .016, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * dark, dark);
        }`,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
    }),
  );
}

export const MIRROR = ORDER.contact - 0.25;
