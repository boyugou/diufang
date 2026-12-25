import * as THREE from 'three';
import type { Look } from './types';

/**
 * Marks on the ground, made the way someone sitting there would make them: a ring
 * scratched around the chosen stone, fingertip dents where it may go, a cross over a
 * dead one, a ring of red pigment around one that may be taken. What the last turn has left
 * behind: a ring pressed around its stone, the hollow where that lay before (`left`), and what
 * is left of the pigment where one was taken (`gone`). Only the point where the stone in the
 * hand will come down is light rather than matter: `land`, or `aim`, wide enough to be seen
 * around a fingertip.
 *
 * What is scratched dims or brightens the ground it is scratched into, so it can be told as
 * well by the lamp as in the shade. Chalk, pigment and light are laid over it.
 */
export type MarkKind = 'ring' | 'dent' | 'cross' | 'red' | 'cursor' | 'last' | 'hint' | 'choice' | 'land' | 'aim' | 'left' | 'gone';
const KINDS: MarkKind[] = ['ring', 'dent', 'cross', 'red', 'cursor', 'last', 'hint', 'choice', 'land', 'aim', 'left', 'gone'];

export interface Mark {
  kind: MarkKind;
  p: number;
  /** seconds before it starts to appear */
  delay?: number;
}

const MAX = 256;
/** seconds to appear, where that is not 0.3 */
const PACE: Partial<Record<MarkKind, number>> = { dent: 0.14, land: 0.12, aim: 0.12 };

interface Live extends Mark {
  slot: number;
  /** where it is, and how far apart the lines are there: on another board the same number is another place */
  at: THREE.Vector3;
  pitch: number;
  k: number;
  wait: number;
  leaving: boolean;
}

const VERT = /* glsl */ `
attribute vec3 aState; // kind, progress, seed
uniform float uPaint, uChalk, uLoose, uSnow, uPitch; uniform vec2 uSun; uniform vec3 uLamp;
varying vec2 vP, vSun; varying vec3 vS; varying float vLoose;
void main(){
  vP = position.xy * length(instanceMatrix[0].xyz) / uPitch; vS = aState; vSun = uSun; vLoose = uLoose;
  if(uLamp.y>0.){
    vec2 to = (uLamp.xz - instanceMatrix[3].xz)*vec2(1.,-1.);
    vSun = normalize(to); vLoose *= smoothstep(0., 7., length(to));
  }
  bool dent = aState.x>.5&&aState.x<1.5, earth = uChalk<.5 && (aState.x<2.5 || aState.x>4.5&&aState.x<5.5 || aState.x>9.5&&aState.x<10.5);
  // Each of the two materials leaves the marks of the other alone, but for the pinch of dust in a dent.
  gl_Position = (uPaint<.5 ? earth : !earth || dent&&uSnow<.5) ? projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.) : vec4(2.);
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vP, vSun; varying vec3 vS; varying float vLoose;
uniform vec3 uDeep, uDust, uLight, uRed; uniform float uPaint, uChalk, uNight, uSnow, uFirm;
float bell(float x){ return exp(-x*x); }                 // pow is not defined for what is below zero
float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }

// Distance to the stroke, honouring how much of it has been drawn; .y is the pressure.
vec2 stroke(vec2 p, float kind, float k, float seed){
  float r = length(p); vec2 way = p/max(r,1e-4);
  float wob = .026*(noise(way*1.6+seed*9.)-.5) + .012*(noise(way*6.+seed+4.)-.5);
  if(kind<.5 || (kind>2.5&&kind<3.5) || kind>5.5){        // rings; the end runs a little past the beginning
    float R = kind<.5 ? .455 : .47, turn = fract((atan(p.y, p.x)+1.9+seed)/6.28318+.5), d = 9.;
    for(int i=-1;i<2;i++){
      float t = turn+float(i), on = clamp(t, 0., k*1.04);
      d = min(d, length(vec2(r-R-wob-.03*(on-.5), (t-on)*6.28318*R)));
    }
    if(kind>5.5&&kind<6.5) d += 9.*step(fract(turn*11.), .38);     // a hint is dashed
    return vec2(d, .7+.5*noise(way*2.+seed+2.));
  }
  if(kind<2.5){                                            // cross
    vec2 q = p + .02*vec2(noise(p*5.+seed), noise(p*5.+seed+7.));
    float s1 = clamp(k*2.,0.,1.), s2 = clamp(k*2.-1.,0.,1.);
    vec2 d1 = normalize(vec2(1.,.92)), d2 = normalize(vec2(-1.,1.05));
    // Long enough to be seen on all four sides of the stone it lies under.
    float t1 = clamp(dot(q,d1), -.60, -.60+1.20*s1), t2 = clamp(dot(q,d2), -.60, -.60+1.20*s2);
    float e1 = s1>0. ? length(q-d1*t1) : 9., e2 = s2>0. ? length(q-d2*t2) : 9.;
    return vec2(min(e1,e2), 1.);
  }
  if(kind<4.5){                                            // corner ticks
    vec2 q = abs(p); float c = .50;
    float L = .15*k;
    float h = length(vec2(max(abs(q.x-(c-L*.5))-L*.5,0.), q.y-c));
    float v = length(vec2(q.x-c, max(abs(q.y-(c-L*.5))-L*.5,0.)));
    return vec2(min(h,v)+wob*.5, 1.);
  }
  return vec2(9., 0.);
}
float groove(vec2 p, float kind, float k, float seed){
  vec2 s = stroke(p, kind, k, seed);
  float w = .030*(1.+.45*uFirm)*s.y, grit = noise(p*38.+seed), d = s.x+.014*(grit-.5)+.010*(noise(p*90.)-.5);
  return -(.72+.5*noise(p*14.+seed))*bell(d/w) + (.30+.45*grit)*bell((d-w*2.)/(w*.8));
}
float middle(vec2 p, float seed){ return length(p*vec2(1., 1.06)*(1.+.12*(noise(p*5.+seed)-.5))) + .014*(noise(p*38.+seed)-.5); }
float dent(vec2 p, float k, float seed){
  float grit = noise(p*38.+seed), d = middle(p,seed) - .19;
  return k*(-mix(.4,1.,uSnow)*(1.-smoothstep(-.05,.0,d)) - (1.-uSnow)*(.60+.3*noise(p*14.+seed))*bell(d/.034) + (.30+.45*grit)*bell((d-.066)/.027));
}
// Where the last stone went: pressed rather than scratched.
float collar(vec2 p, float seed){
  float r = length(p)+.045*(noise(p*7.+seed)-.5)+.020*(noise(p*38.)-.5);
  return smoothstep(.40,.45,r)*(1.-smoothstep(.52+.06*uFirm,.58+.07*uFirm,r));
}
// Where a stone has lain: how far from the middle of that, 1 at its edge. Only the edge is strong: seen from afar, a spot as large as a stone is a stone.
float bed(vec2 p, float seed){ return (length(p*vec2(1.,1.1)) + .11*(noise(p*3.4+seed*5.)-.5) + .020*(noise(p*38.)-.5))/mix(.36,.40,uFirm); }
float brink(float r){ return smoothstep(.56,.84,r)*(1.-smoothstep(.92,1.05,r)); }
float height(vec2 p, float kind, float k, float seed){
  if(kind>9.5){ float r = bed(p,seed); return k*mix(.62,1.,uFirm)*(-mix(.66,.90,max(uSnow,uNight))*max(brink(r),.3-.3*smoothstep(.74,1.,r))+(.26+.36*noise(p*34.+seed))*bell((r-1.12)/.10)); }
  if(kind>4.5) return k*(-mix(.58,.86,uFirm)*collar(p,seed)+(.14+.30*noise(p*34.+seed)+.24*uFirm)*bell((length(p)-.60-.065*uFirm)/.035));
  if(kind>.5&&kind<1.5) return dent(p,k,seed);
  return groove(p,kind,k,seed);
}
void main(){
  float kind=vS.x, k=vS.y, seed=vS.z, pixel=length(fwidth(vP));
  if(k<=.001) discard;
  if(uPaint<.5){
    float e=.012, h=height(vP,kind,k,seed);
    float lit = clamp((height(vP-vSun*e,kind,k,seed)-height(vP+vSun*e,kind,k,seed))/(2.*e)*.062, -1., 1.);
    vec3 deep = mix(uDeep, uDeep*uDeep, .6*uSnow*uFirm);     // snow hides more than half of a shadow
    vec3 f = mix(vec3(1.), deep, clamp(-h,0.,1.));
    f *= mix(vec3(1.), deep, .5*max(-lit,0.)) * (1.+vLoose*(max(lit,0.)+max(h,0.)));
    f = mix(vec3(1.), f, smoothstep(0.,.15,k));
    float keep = clamp(min(f.r,min(f.g,f.b)), 0., 1.);
    gl_FragColor = vec4(f-keep, keep);
    return;
  }
  if(uChalk<.5&&kind<1.5){                                 // where furrows cross it is so dark that only a pinch of dust shows
    float light = .84+.30*noise(vP*46.+seed)+.16*dot(vP,vSun)/.13;
    gl_FragColor = vec4(uDust*light, (1.-smoothstep(.110,.140,middle(vP,seed)+.02*(noise(vP*90.)-.5)))*.88*k);
    return;
  }
  // What sticks out of stone and earth, as far as the screen is fine enough to show it.
  vec2 g = mat2(.8,.6,-.6,.8)*vP, fine = 1.-smoothstep(.7, 1.9, vec2(47.,93.)*pixel);
  float tooth = .5+dot(vec2(.45,.55)*fine, vec2(noise(g*47.+seed*3.), noise(g*93.+seed))-.5);
  if(kind>9.5&&kind<10.5){
    gl_FragColor = vec4(uLight, brink(bed(vP,seed))*(.20+.62*tooth)*mix(.62,1.,uFirm)*k);
  } else if(kind>4.5&&kind<5.5){
    gl_FragColor = vec4(uLight, collar(vP,seed)*(.16+.60*tooth+.18*uFirm)*k);
  } else if(kind>7.5&&kind<9.5){
    float r = length(vP), grow = 1.-pow(1.-k,3.), R = (kind>8.5 ? .62 : .42)*mix(1.45, 1., grow);
    float line = 1.-smoothstep(.006,.019,abs(r-R));
    float halo = bell((r-R)/.075);
    // A pool of light on the ground, brightest in the middle and cut off by the ring.
    float pool = (1.-smoothstep(R-.02,R+.01,r))*(.10+.24*exp(-r*r*14.));
    vec3 light = uNight>.5 ? vec3(1.,.80,.52)*.8 : vec3(1.,.985,.94)*1.05;
    // The halo is dark outside, so that the ring shows on snow as well as on earth.
    float dark = halo*mix(.40,.60,uSnow)*smoothstep(R-.05,R+.02,r);
    float a = max(line, max(pool, dark));
    vec3 shade = mix(vec3(.02,.012,.006), vec3(.018,.026,.050), uSnow);
    gl_FragColor = vec4(mix(shade, light, clamp(max(line,pool)/max(a,1e-3),0.,1.)), a*grow);
  } else {
    // Chalk and red pigment take where the stick presses and the ground meets it, and crumble towards the edges.
    vec2 s = stroke(vP,kind,k,seed);
    bool dot_ = kind<1.5&&kind>.5;
    float q = dot_ ? length(vP)/(.165+.02*seed)+.25*(noise(vP*16.+seed)-.5) : s.x/(.036*(1.+(kind>5.5&&kind<6.5 ? .9 : .5)*uFirm)*s.y);
    float a = smoothstep(.1,.8, .92-.84*q*q*q+1.7*(tooth-.5)) * (dot_ ? k : 1.);
    // one of several that may be taken is fainter than the one that is about to be, and one that is gone has taken some of it along
    gl_FragColor = vec4(kind>2.5 ? uRed*mix(1.,mix(.70,1.35,uFirm),uNight) : uLight, a*(kind>10.5 ? mix(.50,.66,uNight) : kind>6.5 ? mix(.66,.90,uFirm) : .96));
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Marks {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial[]>;
  private uniforms = {
    /** how much of its brightness the ground keeps at the bottom of a groove, and how much paler it gets where it lies loose */
    uDeep: { value: new THREE.Color() },
    uLoose: { value: 0 },
    uSnow: { value: 0 },
    /** as it appears on the screen */
    uDust: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
    uRed: { value: new THREE.Color('#d3125f') },
    uChalk: { value: 0 },
    uSun: { value: new THREE.Vector2(-0.8, -0.6) },
    uLamp: { value: new THREE.Vector3() },
    uNight: { value: 0 },
    uPitch: { value: 1 },
    /** 0 where lines are as far apart as on a small board, 1 where there are fifteen: small marks have to be stronger to be found */
    uFirm: { value: 0 },
  };
  private state: THREE.InstancedBufferAttribute;
  private live: Live[] = [];
  private free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);

  constructor() {
    const material = (paint: 0 | 1, blend?: THREE.ShaderMaterialParameters) =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        uniforms: { ...this.uniforms, uPaint: { value: paint } },
        ...blend,
      });
    // what is there times (colour + alpha), which can be anything from nothing to twice as bright
    const earth = material(0, {
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // Local x, y of the plane before it was laid flat, with y pointing away from the viewer.
    const flat = new Float32Array(geo.attributes.position.count * 3);
    const src = geo.attributes.position;
    for (let i = 0; i < src.count; i++) flat.set([src.getX(i), -src.getZ(i), 0], i * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(flat, 3));
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.state.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aState', this.state);
    geo.addGroup(0, Infinity, 0);
    geo.addGroup(0, Infinity, 1);
    this.mesh = new THREE.InstancedMesh(geo, [earth, material(1)], MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  setLook(look: Look, sun: THREE.Vector3) {
    const u = this.uniforms;
    const [mark, dust] = [look.mark, look.dust].map((c) => c.clone().convertLinearToSRGB());
    const pale = dust.getHSL({ h: 0, s: 0, l: 0 }).l;
    const snow = pale > 0.9;
    // Nobody has chalk by the lamp, where earth is scratched and `mark` is only the pale edge of a scratch.
    u.uChalk.value = look.markLight && !look.dark ? 1 : 0;
    u.uLight.value.copy(look.mark);
    if (look.dark) {
      u.uDeep.value.setRGB(0.33, 0.23, 0.17);
      u.uDust.value.setRGB(0.9, 0.66, 0.46);
    } else {
      const k = snow ? 0.55 : 0.9; // light goes through snow, and not through earth
      u.uDeep.value.setRGB((mark.r / dust.r) ** k, (mark.g / dust.g) ** k, (mark.b / dust.b) ** k);
      u.uDust.value.copy(dust).lerp(new THREE.Color(1, 1, 1), 0.2);
    }
    u.uLoose.value = 1.1 * (1 - pale);
    u.uSnow.value = snow ? 1 : 0;
    u.uNight.value = look.dark ? 1 : 0;
    u.uSun.value.set(sun.x, -sun.z).normalize();
    u.uLamp.value = look.lamp ?? new THREE.Vector3();
  }

  /** Marks that were already there stay as they are; new ones are drawn, others are wiped away. */
  set(marks: Mark[], at: (p: number) => THREE.Vector3, pitch = 1) {
    this.uniforms.uPitch.value = pitch;
    this.uniforms.uFirm.value = Math.min(1, (1 - pitch) * (15 / 7));
    const is = (l: Live, m: Mark) => !l.leaving && l.kind === m.kind && l.p === m.p && l.pitch === pitch && l.at.equals(at(m.p));
    for (const l of this.live) if (!marks.some((m) => is(l, m))) l.leaving = true;
    for (const m of marks) {
      if (this.live.some((l) => is(l, m))) continue;
      const slot = this.free.pop();
      if (slot === undefined) return;
      const seed = ((m.p * 7919) % 97) / 97;
      const p = at(m.p);
      this.live.push({ ...m, slot, at: p, pitch, k: 0, wait: m.delay ?? 0, leaving: false });
      const size = (m.kind === 'aim' ? 2.1 : 1.5) * pitch;
      this.mesh.setMatrixAt(
        slot,
        new THREE.Matrix4().makeBasis(new THREE.Vector3(size, 0, 0), new THREE.Vector3(0, 0, -size), new THREE.Vector3(0, 1, 0)).setPosition(p.x, 0.004, p.z),
      );
      this.state.setXYZ(slot, KINDS.indexOf(m.kind), 0, seed);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    this.state.needsUpdate = true;
  }

  /** Returns true while something is still changing. */
  update(dt: number) {
    let moving = false;
    for (const l of [...this.live]) {
      if (l.leaving) l.k -= dt / 0.16;
      else if (l.wait > 0) {
        l.wait -= dt;
        moving = true;
        continue;
      } else if (l.k < 1) l.k = Math.min(1, l.k + dt / (PACE[l.kind] ?? 0.3));
      else continue;
      moving = true;
      this.state.setY(l.slot, Math.max(0, l.k));
      if (l.k <= 0) {
        this.free.push(l.slot);
        this.live.splice(this.live.indexOf(l), 1);
      }
    }
    if (moving) this.state.needsUpdate = true;
    return moving;
  }

  dispose() {
    this.mesh.geometry.dispose();
    for (const m of this.mesh.material) m.dispose();
  }
}
