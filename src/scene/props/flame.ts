import * as THREE from 'three';
import { GLSL_NOISE, type Kit } from './kit';

const FLAME_H = 0.7;

/**
 * An oil flame as a small volume of light, so that it has the right shape from every side:
 * seen from above it is a short drop with the wick in its middle. `ro` and `rd` are relative
 * to the tip of the wick. Returns colour already multiplied by coverage, then coverage.
 */
const GLSL_FLAME = /* glsl */ `
uniform float uFlame;     // time, or a fixed moment with reduced motion
uniform float uWaver;     // 0 steady … 1 caught by a draught
// how far it leans at height y; all of it shares the sway
vec2 lean(float y, vec2 sway){
  float quick = noise(vec3(uFlame*2.3, y*1.3-uFlame*1.4, 7.))-.5, lick = noise(vec3(y*1.6-uFlame*1.9, uFlame*1.8, 4.))-.5;
  return y*y*(.04+.32*uWaver)*(sway*1.6 + vec2(quick, lick)*.7);
}
vec4 flame(vec3 ro, vec3 rd){
  float H = ${FLAME_H.toFixed(2)}*(.95+.14*(noise(vec3(uFlame*1.7, 1., 5.))-.5)*(1.+2.*uWaver));
  float mid = dot(vec3(0., H*.44, 0.)-ro, rd), dt = 1.3*H/float(STEPS);
  vec2 sway = vec2(noise(vec3(uFlame*.55, 3., 1.)), noise(vec3(uFlame*.4, 9., 2.)))-.5;
  vec3 light = vec3(0.); float soot = 0., mantle = 0.;
  for(int i=0; i<STEPS; i++){
    vec3 p = ro + rd*(mid-.65*H+(float(i)+.5)*dt);
    float y = p.y/H, v = (y+.13)/1.13;
    if(v<=0. || v>=1.) continue;
    float k = length(p.xz-lean(y, sway))/(.268*pow(v, .46)*pow(1.-v, .98));     // round low down, drawn out to a point
    if(k>1.3) continue;
    // nothing burns yet in the cone of vapour round the wick
    float cone = smoothstep(.95, .35, k+smoothstep(.0, .50, y));
    float e = (1.-smoothstep(.60, 1., k))*smoothstep(-.05, .34, y)*(1.-.97*cone);
    light += e*mix(vec3(1.,.28,.025), vec3(1.,.56,.14), smoothstep(1.,.35,k)*smoothstep(1.05,.45,y));
    soot += e;
    mantle += exp(-pow((k-.9)*6., 2.))*smoothstep(.30,-.02,y)*smoothstep(-.13,-.05,y);
  }
  vec3 c = light/max(soot, 1e-4);
  soot *= dt*30.; mantle *= dt*30.;
  c = mix(c, vec3(1.,.73,.30), smoothstep(.5, 2.8, soot));
  c = mix(c, vec3(1.,.89,.62), smoothstep(2.0, 5.2, soot));
  float a = 1.-exp(-soot*1.5);
  return vec4(c*a + vec3(.03,.10,.55)*(1.-exp(-mantle*.55))*(1.-a), a);
}
`;

/**
 * What the flame itself throws on things right beside it. The lamp light of the scene hangs
 * higher, so that shadows on the board stay short; close to the wick that would look wrong.
 */
export const GLSL_FIRELIGHT = /* glsl */ `
uniform vec3 uFire; uniform float uGlow;
vec3 firelight(vec3 at, vec3 n, vec3 v, vec3 colour, float rough, float shine){
  vec3 l = uFire+vec3(0.,.26,0.)-at; float d2 = dot(l, l); l /= sqrt(d2);
  float nl = saturate(dot(n, l)), a = rough*rough+.012, nh = saturate(dot(n, normalize(l+v)));
  float lobe = a/(nh*nh*(a*a-1.)+1.); lobe *= lobe*.08;
  float edge = shine*(.04+.96*pow(1.-saturate(dot(n, v)), 5.));
  return uGlow*vec3(1.,.56,.22)*nl*(colour*.55 + lobe*edge)/(d2+.05);
}
`;

export interface Flame {
  object: THREE.Group;
  /** The tip of the wick, in the world. */
  at: THREE.Vector3;
  uniforms: { uFire: THREE.IUniform<THREE.Vector3>; uGlow: THREE.IUniform<number>; uFlame: THREE.IUniform<number> };
  /** A draught, as from a wing passing close by. */
  disturb(k: number): void;
  update(dt: number, time: number): void;
}

/** The flame on a wick whose tip is the origin, with a faint halo. */
export function flame(kit: Kit): Flame {
  const at = new THREE.Vector3();
  const uniforms = { uFire: { value: at }, uGlow: { value: 1 }, uFlame: { value: 3.2 } };
  const waver = { value: 0 };
  const quad = kit.keep(new THREE.PlaneGeometry(2, 2));
  const billboard = (size: number) => /* glsl */ `uniform vec3 uFire; varying vec3 vAt; varying vec2 vP;
    void main(){
      vP = position.xy;
      vAt = vec3(0., ${(FLAME_H * 0.44).toFixed(3)}, 0.) + (vec4(position.xy*${size.toFixed(3)}, 0., 0.)*viewMatrix).xyz;
      gl_Position = projectionMatrix*viewMatrix*vec4(uFire+vAt, 1.);
    }`;
  const fire = kit.keep(
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uWaver: waver },
      defines: { STEPS: { low: 16, mid: 24, high: 32 }[kit.quality] },
      vertexShader: billboard(FLAME_H * 0.7),
      fragmentShader: /* glsl */ `uniform vec3 uFire; varying vec3 vAt;
        ${GLSL_NOISE}${GLSL_FLAME}
        void main(){
          vec3 ro = cameraPosition-uFire;
          vec4 f = flame(ro, normalize(vAt-ro));
          gl_FragColor = vec4(f.rgb/max(f.a, .02), 1.);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb*max(f.a, .02), f.a);
        }`,
      premultipliedAlpha: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const halo = kit.keep(
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms },
      vertexShader: billboard(1.7),
      fragmentShader: /* glsl */ `varying vec2 vP; uniform float uGlow;
        void main(){
          float a = max(1.-length(vP), 0.);
          float dither = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))/255.;
          gl_FragColor = vec4(vec3(1.,.50,.17)*(.11*a*a*a + .09*pow(a, 9.))*uGlow + dither, 1.);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const object = new THREE.Group();
  const body = new THREE.Mesh(quad, fire);
  const air = new THREE.Mesh(quad, halo);
  body.renderOrder = 7;
  air.renderOrder = 8;
  for (const m of [body, air]) m.frustumCulled = false;
  object.add(body, air);

  let draught = 0;
  return {
    object,
    at,
    uniforms,
    disturb(k) {
      draught = Math.max(draught, k);
    },
    update(dt, time) {
      draught *= Math.exp(-dt * 1.6);
      // Mostly it stands almost still; now and then the night air moves.
      const lazy = 0.5 + 0.5 * Math.sin(time * 0.37) * Math.sin(time * 0.23 + 1);
      waver.value += (0.08 + 0.26 * lazy ** 3 + draught - waver.value) * Math.min(1, dt * 4);
      uniforms.uFlame.value = time;
      uniforms.uGlow.value = 1 + (0.03 + 0.09 * waver.value) * (Math.sin(time * 9.1) * 0.5 + Math.sin(time * 5.3 + 2) * 0.6 + Math.sin(time * 14.7 + 1) * 0.35);
    },
  };
}
