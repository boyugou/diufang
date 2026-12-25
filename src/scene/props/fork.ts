import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { field } from './layout';
import { rgb, type Kit } from './kit';
import { tube } from './tube';
import { tell, woodMaterial } from './wood';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * A fork for straw, which is no carpenter's work: a young tree was trained for years until it had three tines. It lies
 * with them towards +z, flat on the ground, and its handle rises behind it onto a heap `rise` high at five units.
 */
export function fork(kit: Kit, rise: number): THREE.Mesh {
  // how thick a stem is: round, with a swelling wherever a twig was once cut off
  const stem = (from: number, to: number, seed: number, knots: number, blunt = false) => (t: number, a: number) => {
    const at = t * knots + seed;
    const knot = Math.exp(-Math.pow(((at % 1) - 0.5) * 11, 2)) * field(Math.floor(at) * 3.3, seed * 9);
    const end = blunt ? 1 : Math.sqrt(Math.max(0.004, 1 - Math.pow(Math.max(0, t - 0.97) / 0.03, 2)));
    return THREE.MathUtils.lerp(from, to, t) * (1 + 0.12 * (field(t * knots * 2.3 + seed, Math.cos(a) + 4) - 0.5) + 0.22 * knot * (0.6 + 0.4 * Math.cos(a - seed * 9))) * end;
  };
  const [steps, sides] = [kit.fine(12, 6), kit.fine(8, 5)];
  const y = (z: number) => 0.13 + (rise * -z) / 5;
  const handle = tube([V(0.3, y(-7.7), -7.7), V(0.09, y(-6), -6), V(-0.04, y(-4) + 0.05, -4), V(0.05, y(-2), -2), V(0.02, 0.17, -0.5), V(0, 0.13, 0.12)], {
    steps: kit.fine(26, 10),
    sides,
    caps: 0,
    radius: (t, a) => stem(0.092, 0.115, 0.2, 7, true)(t, a) * (1 + 0.38 * THREE.MathUtils.smoothstep(t, 0.93, 0.985)),
  });
  // the outer two leave one after the other, not at the same place
  const middle = tube([V(0, 0.13, 0), V(0.03, 0.1, 0.8), V(-0.03, 0.1, 1.7), V(0.02, 0.17, 2.75)], { steps, sides, radius: stem(0.108, 0.04, 0.6, 3) });
  const left = tube([V(-0.01, 0.15, -0.34), V(-0.16, 0.13, 0.02), V(-0.52, 0.11, 0.5), V(-0.88, 0.1, 1.2), V(-0.97, 0.13, 1.95), V(-0.9, 0.24, 2.62)], { steps, sides, radius: stem(0.1, 0.038, 1.3, 3) });
  const right = tube([V(0.01, 0.14, -0.14), V(0.2, 0.12, 0.2), V(0.6, 0.1, 0.72), V(0.93, 0.1, 1.45), V(0.95, 0.15, 2.2), V(0.84, 0.27, 2.8)], { steps, sides, radius: stem(0.098, 0.037, 2.1, 3) });
  const parts = [tell(handle, 0.31, 8, 0.22), tell(middle, 0.62, 2.8, 0.16), tell(left, 0.17, 3.2, 0.16), tell(right, 0.83, 3.3, 0.16)];
  const g = kit.keep(mergeGeometries(parts)!);
  for (const p of parts) p.dispose();
  return kit.mesh(g, woodMaterial(kit, 'fork', { pale: '#cbb083', dark: '#866640', dust: '#cdb27f', gloss: 0.55 }));
}

/** A grain of wheat: plump, with a crease along its belly. */
export function grain(kit: Kit): THREE.BufferGeometry {
  const g = tube([V(-0.068, 0, 0), V(0, 0.004, 0), V(0.068, 0, 0)], {
    steps: kit.fine(6, 4),
    sides: kit.fine(8, 5),
    radius: (t, a) => 0.033 * Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.62) * (1 - 0.22 * Math.exp(-Math.pow((a - Math.PI) * 2.6, 2))),
  });
  g.translate(0, 0.028, 0);
  return g;
}

export function grainMaterial(kit: Kit) {
  return kit.surface({
    name: 'grain',
    vertexPars: 'attribute vec2 aRound; attribute vec4 aKind; varying vec2 vRound; varying vec4 vKind;',
    vertex: 'vRound = aRound; vKind = aKind;',
    fragment: /* glsl */ `
      varying vec2 vRound; varying vec4 vKind;
      void surf(inout Surf s){
        float crease = exp(-pow((vRound.x-3.1416)*2.6, 2.)), tip = smoothstep(.75,1., abs(vRound.y*2.-1.));
        vec3 c = mix(${rgb('#b98645')}, ${rgb('#dfb872')}, vKind.x);
        c = mix(c, ${rgb('#e6c990')}, .35*smoothstep(.5,.9, noise(vec3(vRound.x*2., vRound.y*6., vKind.x*30.))));
        s.colour = mix(c, ${rgb('#5d3513')}, .6*crease+.35*tip);
        s.rough = .5;
      }`,
  });
}
