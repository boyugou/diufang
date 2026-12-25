import * as THREE from 'three';
import { field } from './layout';
import { rgb, type Kit, type Rand } from './kit';
import { tube } from './tube';

/** A beam hewn with an adze: four sides, no edge quite sharp or quite straight, and its ends sawn off. */
export function beam(kit: Kit, from: THREE.Vector3, to: THREE.Vector3, wide: number, high: number, rand: Rand): THREE.BufferGeometry {
  const steps = kit.fine(8, 3);
  const off = rand.next() * 60;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const p = from.clone().lerp(to, i / steps);
    p.y += (field(i * 0.7 + off, 1) - 0.5) * 0.07;
    p.z += (field(i * 0.7 + off, 9) - 0.5) * 0.07;
    return p;
  });
  const g = tube(path, {
    steps,
    sides: kit.fine(12, 8),
    caps: 0,
    radius(t, a) {
      // a square with round corners, and the marks of the blade along it
      const [c, s] = [Math.abs(Math.cos(a)) / (high / 2), Math.abs(Math.sin(a)) / (wide / 2)];
      const square = Math.pow(Math.pow(c, 7) + Math.pow(s, 7), -1 / 7);
      return square * (0.95 + 0.1 * field(t * 9 + off, Math.round((a / Math.PI) * 2) * 3.1 + off)) * (1 - 0.1 * Math.exp(-Math.pow(Math.min(t, 1 - t) * 30, 2)));
    },
  });
  tell(g, rand.next(), from.distanceTo(to), (wide + high) / 2);
  return g;
}

/** Gives a tube what the wood needs to know. `aWood`: its seed, its length, its thickness. */
export function tell(g: THREE.BufferGeometry, seed: number, long: number, thick: number) {
  const n = g.attributes.position.count;
  const all = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) all.set([seed, long, thick], i * 3);
  g.setAttribute('aWood', new THREE.BufferAttribute(all, 3));
  return g;
}

/** Wood that has been in the sun and in people's hands for years: fibres along it, fine cracks, a knot here and there. */
export function woodMaterial(kit: Kit, name: string, o: { pale: string; dark: string; dust: string; gloss: number }) {
  return kit.surface({
    name: `wood-${name}`,
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec2 aRound; attribute vec3 aWood; varying vec2 vRound; varying vec3 vWood;',
    vertex: 'vRound = aRound; vWood = aWood;',
    fragment: /* glsl */ `
      varying vec2 vRound; varying vec3 vWood;
      vec3 fibre(){
        // round it, a place on a ring, so that no seam shows
        float along = vRound.y*vWood.y, k = 1.6*vWood.z;
        vec2 ring = vec2(cos(vRound.x), sin(vRound.x))*k;
        vec2 knot = vec2(along - vWood.y*(.2+.6*fract(vWood.x*7.7)), (mod(vRound.x - 6.283*fract(vWood.x*3.1) + 3.1416, 6.283)-3.1416)*vWood.z*.5);
        float near_ = exp(-dot(knot, knot)*22.);
        ring *= 1.+.6*near_;
        return vec3(ring*9. + vWood.x*30., along*.9 + near_*1.6);
      }
      float crack(vec3 f){ return smoothstep(.74,.86, noise(vec3(f.xy*.75, f.z*.42)+3.)); }
      float relief(vec3 q){ if(vRound.y < 0. || vRound.y > 1.) return 0.; vec3 f = fibre(); return .010*noise(f) + .006*noise(f*vec3(2.7,2.7,1.5)) - .030*crack(f); }
      void surf(inout Surf s){
        vec3 f = fibre(); float a = noise(f), b = noise(f*vec3(3.1,3.1,1.7)), c0 = crack(f), n = fbm(vQ*1.1+vWood.x*9.);
        vec3 c = mix(${rgb(o.dark)}, ${rgb(o.pale)}, smoothstep(.15,.85, .55*a+.30*b+.35*n));
        c = mix(c, c*vec3(1.12,.98,.80), smoothstep(.45,.7, n));
        c = mix(c, ${rgb('#2c2014')}, .75*c0);
        float up = smoothstep(.2,1., normalize(vNormal*mat3(viewMatrix)).y);
        c = mix(c, ${rgb(o.dust)}, .45*up*smoothstep(.45,.75, fbm(vQ*3.+4.)));
        // the ends show the rings
        float end = step(1.001, vRound.y)+step(vRound.y, -.001);
        c = mix(c, mix(${rgb(o.dark)}, ${rgb(o.pale)}, .25+.4*noise(vQ*9.)), min(end, 1.));
        s.colour = c*(.9+.2*b);
        s.rough = mix(.95, ${o.gloss.toFixed(2)}, 1.-c0);
        s.open = 1.-.5*c0;
      }`,
  });
}
