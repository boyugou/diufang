import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, spin, tint } from './dress';
import { Form, lathe } from './form';
import { between, random, type Rng } from './random';
import { soft, type Solid } from './solid';
import type { Kind } from './surface';

const { smoothstep } = THREE.MathUtils;

/**
 * A Yunnan stone is a drop of molten glass, so it has one flat side and one domed side, with
 * a round lip between them. `up` says which side faces the sky.
 */
function drop(r: Rng, rings: number, around: number, up: 'flat' | 'dome', noise: Solid['at']) {
  const form = new Form();
  form.sink = -0.008; // a flat stone lies on top of the grit
  const radius = between(r, 0.325, 0.338);
  const height = between(r, 0.185, 0.205);
  const [waist, lip] = [between(r, 0.048, 0.056), between(r, 0.06, 0.07)];
  const o = r() * 9;
  // From the middle of the flat side out to the lip, up round the waist and over the dome.
  const profile = (t: number): [number, number] => {
    if (t < 0.18) {
      const d = t / 0.18;
      return [d * (radius - lip), -0.008 * (1 - d * d)];
    }
    if (t < 0.45) {
      const a = ((0.45 - t) / 0.27) * Math.PI * 0.5;
      return [radius - lip * (1 - Math.cos(a)), waist * (1 - Math.sin(a))];
    }
    const a = ((1 - t) / 0.55) * Math.PI * 0.5;
    return [Math.sin(a) * radius, waist + (height - waist) * Math.cos(a) ** 1.45];
  };
  const flip = up === 'flat' ? -1 : 1;
  const rays = Array.from({ length: around }, (_, i) => {
    const a = (i / around) * Math.PI * 2 * flip;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return { c, s, k: 1 + 0.018 * noise(o + c * 0.12, s * 0.12, 0.5) };
  });
  lathe(form, rings, rays, (t) => {
    const [d, h] = profile(t);
    // The two sides, without the lip between them. Only black stones need to know.
    const face = up === 'flat' ? 1 - smoothstep(t, 0.18, 0.4) * (1 - smoothstep(t, 0.5, 0.7)) : 0;
    return ({ c, s, k }) => {
      const y = h + 0.005 * noise(o + d * c * 0.8, d * s * 0.8, t < 0.3 ? 0.2 : 0.7);
      return { at: [c * d * k, y * flip, s * d * k], traits: [d / radius, face, 0, 0] };
    };
  });
  const lean = up === 'flat' ? between(r, 0.02, 0.07) : 0;
  const a = r() * Math.PI * 2;
  return form.build(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), lean));
}

const GLASS = /* glsl */ `
uniform mat3 uFrame;
uniform vec3 uBody, uRim, uThick;   // of the glass, of its thin edge, and what it swallows per unit
uniform vec4 uGlass;                // roughness, clouds inside, how much light comes out again, shine of the edge
// Light that went in on the other side: the further it had to go, the less comes out.
vec3 seep(vec3 l, vec3 n){
  vec3 r = uBulk*vec3(1., .5, 1.), e = (l*normalMatrix)/r, c = (vRest - vec3(0., r.y, 0.))/r;
  // It gets to a black face by way of the lip only, and some way in before it is scattered at all.
  float far = .05 + max(vTraits.y*(1. - vTraits.x)*uBulk.x, -2.*dot(c, e)/dot(e, e));
  return RECIPROCAL_PI*uGlass.z*(1. - uDust)*smoothstep(.45, -.15, dot(n, l))*exp(-uThick*far);
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = uFrame*p + uShift;
  vec4 a = swell(q, vec3(.8), 0.);
  vec4 b = grain(q, vec3(2.2), .3);
  float thin = smoothstep(.80, 1., vTraits.x);
  s.colour = mix(uBody, uRim, thin*(.75 + .8*a.w))*(1. + uGlass.y*(a.w + .5*b.w));
  s.rough = uGlass.x + .15*b.w;
  // A flat side that did not bulge a little would mirror the sun with all of its face at once.
  s.slope = a.xyz*.0035*uFrame - .35*vTraits.y*vec3(p.x, 0., p.z)/uBulk.x;
}`;

// The large bias in the shadows leaves out the stone's own and keeps those of other things.
const GLOW = /* glsl */ `
// Mirrored in full, the sun would turn a black face brown, and the sky or the moon turn it blue.
// The lip may shine: that is a thin line, and tells the stones of a heap apart in the dark.
reflectedLight.directSpecular = mix(reflectedLight.directSpecular, .07*pale(reflectedLight.directSpecular), vTraits.y);
reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, pale(reflectedLight.indirectSpecular), vTraits.y);
{
  // The lip is smooth from the melt, and mirrors a line of sky where one looks along it.
  float along = (1. - saturate(dot(normal, geometryViewDir)))*smoothstep(.80, .95, vTraits.x);
  reflectedLight.indirectSpecular += irradiance*(RECIPROCAL_PI*uGlass.w*(1. - uDust)*along*along*smoothstep(-.3, .6, facing.y));
}
#if NUM_DIR_LIGHTS > 0
{
  DirectionalLight sun = directionalLights[0];
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow s = directionalLightShadows[0];
  if (receiveShadow) sun.color *= getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.04, s.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  reflectedLight.directDiffuse += sun.color*shLeaves*seep(sun.direction, normal);
}
#endif
#if NUM_POINT_LIGHTS > 0
{
  IncidentLight flame;
  getPointLightInfo(pointLights[0], geometryPosition, flame);
  #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
  PointLightShadow s = pointLightShadows[0];
  if (receiveShadow) flame.color *= getPointShadow(pointShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.03, s.shadowRadius, vPointShadowCoord[0], s.shadowCameraNear, s.shadowCameraFar);
  #endif
  reflectedLight.directDiffuse += flame.color*seep(flame.direction, normal);
}
#endif
`;

interface Glass {
  body: string;
  rim: string;
  by: number;
  /** roughness, clouds inside, how much light comes out again, shine of the edge */
  glass: [number, number, number, number];
  thick: [number, number, number];
}

const stones = (name: string, up: 'flat' | 'dome', first: number, look: Glass) =>
  (q: Quality): Kind => {
    const [rings, around] = { low: [9, 22], mid: [16, 36], high: [24, 60] }[q];
    return {
      name,
      shapes: 5,
      shape: (i) => drop(random(first + i), rings, around, up, soft(q).at),
      glsl: GLASS,
      lit: GLOW,
      dress(seed) {
        const r = random(seed * 7 + first);
        return {
          uFrame: { value: spin(r) },
          uShift: { value: drift(r) },
          uBody: { value: tint(r, look.body, look.by) },
          uRim: { value: tint(r, look.rim, look.by) },
          uGlass: { value: new THREE.Vector4(...look.glass) },
          uThick: { value: new THREE.Vector3(...look.thick) },
        };
      },
    };
  };

export const black = stones('black', 'flat', 1300, { body: '#121211', rim: '#17221b', by: 0.12, glass: [0.35, 0.3, 0.035, 0.7], thick: [66, 34, 48] });
export const white = stones('white', 'dome', 1400, { body: '#e0dbca', rim: '#c4c5a6', by: 0.03, glass: [0.32, 0.12, 0.8, 0], thick: [3.6, 3.9, 6] });
