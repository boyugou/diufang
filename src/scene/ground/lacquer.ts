import * as THREE from 'three';
import { SHADE_KEY } from '../shade';
import { RED } from '../window';
import { groundMaterial, type View } from './view';

/** What the table on the kang tells its material: half its size, and how far its middle lies in front of the board's. */
export interface Cut {
  [uniform: string]: THREE.IUniform;
  kaHalf: { value: THREE.Vector3 };
}
/** Radius of its corners. */
export const CORNER = 1;
/** It was not set down quite straight. */
export const AWRY = 0.018;

/** Tells how far it is to the edge of the table. */
export const EDGE = /* glsl */ `
uniform vec3 kaHalf;
float kaEdge(vec2 p) {
  p = mat2(${Math.cos(AWRY).toFixed(6)}, ${Math.sin(AWRY).toFixed(6)}, ${(-Math.sin(AWRY)).toFixed(6)}, ${Math.cos(AWRY).toFixed(6)}) * p;
  vec2 q = abs(p - vec2(0., kaHalf.z)) - kaHalf.xy + ${CORNER.toFixed(2)};
  return ${CORNER.toFixed(2)} - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
}
`;

/** Sleeves have rubbed the edge of the table down to the wood, and red paper lends its colour to the light that comes through it. */
const WORN = /* glsl */ `
{
  float e = kaEdge(vGround);
  if (e < 1.3) {
    float broad = texture2D(gGrain, vGround * .061).b - .5, fine = texture2D(gGrain, vGround * vec2(.21, .5)).b - .5;
    float gone = 1. - smoothstep(.10, .62, e + 1.5 * broad + .5 * fine);
    float streak = texture2D(gGrain, vGround * vec2(.05, .9) + .3).b;
    vec3 wood = mix(vec3(.146, .090, .048), vec3(.287, .207, .125), smoothstep(.25, .75, streak));
    float grime = smoothstep(.0, .5, gone) * (1. - smoothstep(.5, .95, gone));
    diffuseColor.rgb = mix(diffuseColor.rgb, wood, .88 * gone) * (1. - .22 * grime);
    roughnessFactor = mix(roughnessFactor, .72, gone);
  }
  vec3 at = cameraPosition - vViewPosition * mat3(viewMatrix);
  float pasted = 1. - texture2D(shTex, vec2(dot(at, shU), dot(at, shV)) * shForm.y).g;
  gSelf *= mix(vec3(1.), ${RED}, pasted);
}
`;

/** The material of the table on the kang. */
export function lacquer(v: View, cut: Cut, plate = false): THREE.MeshStandardMaterial {
  const m = groundMaterial(v, { slab: true, plate });
  const build = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    build.call(m, s, r);
    Object.assign(s.uniforms, cut);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `${EDGE}\nvoid main() {`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${WORN}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= .55;');
  };
  m.customProgramCacheKey = () => `lacquer${+plate}${SHADE_KEY}`;
  return m;
}
