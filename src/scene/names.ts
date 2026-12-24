import * as THREE from 'three';
import { pitchOf, type BoardSize } from './layout';
import type { Look } from './types';

/** Letters and digits as somebody with a stick would write them, in a square of 1 by 1 with y pointing down. Up to eight lines need the first sixteen. */
const SIGNS: [sign: string, strokes: string][] = [
  ['a', 'M.71 .44C.6 .3 .28 .34 .28 .62C.28 .92 .62 .9 .71 .64M.72 .36C.71 .6 .7 .76 .76 .86'],
  ['b', 'M.32 .12L.31 .86M.31 .58C.42 .36 .75 .42 .73 .65C.71 .9 .42 .94 .31 .78'],
  ['c', 'M.72 .44C.58 .3 .28 .38 .28 .62C.28 .9 .58 .94 .73 .78'],
  ['d', 'M.69 .12L.7 .86M.7 .58C.59 .36 .26 .42 .28 .65C.3 .9 .59 .94 .7 .78'],
  ['e', 'M.29 .62L.72 .58C.7 .32 .3 .32 .28 .62C.27 .92 .58 .94 .74 .78'],
  ['f', 'M.7 .2C.54 .06 .44 .16 .43 .36L.42 .88M.25 .43L.64 .41'],
  ['g', 'M.7 .42C.58 .28 .28 .32 .28 .55C.28 .78 .6 .78 .7 .58M.7 .34L.7 .8C.68 .99 .4 .98 .29 .88'],
  ['h', 'M.32 .12L.31 .86M.31 .6C.42 .38 .68 .36 .7 .58L.71 .86'],
  ['1', 'M.36 .3L.54 .13L.53 .87'],
  ['2', 'M.3 .32C.34 .08 .71 .08 .68 .34C.65 .54 .38 .66 .28 .85L.75 .84'],
  ['3', 'M.3 .22C.46 .05 .74 .15 .67 .34C.62 .46 .52 .48 .44 .48C.64 .47 .78 .6 .69 .77C.6 .93 .38 .92 .27 .78'],
  ['4', 'M.57 .13L.24 .6L.79 .59M.62 .36L.61 .88'],
  ['5', 'M.7 .14L.37 .15L.32 .48C.5 .35 .76 .46 .71 .69C.66 .92 .4 .92 .27 .78'],
  ['6', 'M.65 .13C.42 .24 .28 .46 .28 .66C.28 .93 .71 .92 .71 .66C.7 .43 .4 .42 .3 .62'],
  ['7', 'M.27 .17L.74 .15C.6 .4 .47 .62 .43 .88'],
  ['8', 'M.5 .46C.26 .38 .3 .12 .5 .12C.72 .12 .74 .38 .5 .46C.22 .56 .24 .88 .5 .88C.78 .88 .78 .56 .5 .46'],
  ['i', 'M.41 .43L.52 .41L.52 .74C.52 .88 .6 .9 .67 .83M.505 .2L.515 .21'],
  ['j', 'M.46 .43L.6 .41L.6 .8C.59 1 .39 .99 .3 .9M.595 .2L.605 .21'],
  ['k', 'M.33 .12L.32 .86M.69 .4C.58 .53 .46 .61 .33 .65M.45 .6C.55 .68 .63 .77 .74 .86'],
  ['l', 'M.44 .12L.43 .7C.43 .88 .55 .91 .66 .82'],
  ['m', 'M.2 .4L.2 .86M.2 .57C.27 .36 .46 .36 .48 .57L.48 .86M.48 .57C.56 .36 .76 .36 .78 .58L.79 .86'],
  ['n', 'M.32 .4L.31 .86M.31 .6C.42 .36 .68 .36 .7 .58L.71 .86'],
  ['o', 'M.52 .37C.32 .36 .27 .54 .28 .65C.3 .92 .7 .93 .72 .64C.73 .44 .62 .36 .47 .38'],
  ['9', 'M.7 .35C.7 .07 .3 .07 .3 .34C.31 .58 .63 .58 .7 .37C.71 .6 .65 .78 .43 .88'],
  ['0', 'M.52 .12C.27 .12 .26 .44 .27 .55C.29 .96 .71 .96 .73 .52C.75 .22 .66 .11 .46 .13'],
];
const ACROSS = 8;
const PX = 64;

/** How wide a sign is, and how far its middle is from the line it names, where lines are 1 apart. */
const SIZE = 0.46;
const OFF = 0.55;
/** The first digit of a number is always a 1, and stands this much of a sign to the left of the second. */
const TEN = 0.42;

/**
 * The same where lines are `pitch` apart, and how far the names reach beyond the lines below the board and to the left of it.
 * Closer lines have smaller names, but these shrink far less than everything else, for they are there to be read.
 */
export function signs(pitch: number, rows = 0) {
  const size = SIZE * pitch ** 0.4;
  const off = (OFF - SIZE / 2) * pitch + size / 2;
  const reach = off + size / 2;
  return { size, off, reach, left: rows > 9 ? reach + 0.16 * size : reach };
}

/** The first signs side by side, in so many rows: black where nothing is, and lighter the closer to the middle of a stroke. */
function sheet(down: number) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [ACROSS * PX, down * PX];
  const c = canvas.getContext('2d')!;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.lineCap = c.lineJoin = 'round';
  SIGNS.slice(0, ACROSS * down).forEach(([, strokes], i) => {
    const path = new Path2D(strokes);
    c.setTransform(PX, 0, 0, PX, (i % ACROSS) * PX, Math.floor(i / ACROSS) * PX);
    for (let k = 1; k <= 9; k++) {
      const grey = Math.round((k / 9) * 255);
      c.strokeStyle = `rgb(${grey},${grey},${grey})`;
      c.lineWidth = 0.25 * (1 - k / 10);
      c.stroke(path);
    }
  });
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 4;
  return t;
}

const VERT = /* glsl */ `
uniform float uSize;
varying vec2 vUv, vP;
void main(){
  vUv = uv; vP = position.xz / uSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv, vP;
uniform sampler2D uInk; uniform vec3 uDark, uLight; uniform vec2 uSun; uniform float uChalk, uShow, uDown;
float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
/** How close to the middle of a stroke, 0 to 1. The hand that drew it was not quite steady. */
float ink(vec2 by){
  vec2 p = vP + by*vec2(1.,-1.);
  vec2 off = by + .016*(vec2(noise(p*13.), noise(p*13.+31.))-.5);
  return texture2D(uInk, vUv + off/${SIZE.toFixed(3)}/vec2(${ACROSS}., uDown)).r;
}
float height(vec2 by){
  float d = ink(by), grit = .75+.5*noise((vP+by)*38.);
  return -smoothstep(.42,.9,d) + .42*grit*smoothstep(.02,.22,d)*(1.-smoothstep(.26,.5,d));
}
void main(){
  float a; vec3 c;
  if(uChalk>.5){
    float grain = smoothstep(.20,.62,noise(vP*46.)*.65+noise(vP*17.)*.35);
    a = smoothstep(.5,.72,ink(vec2(0.)))*mix(.55,1.,grain)*.8;
    c = uLight;
  } else {
    float e = .012;
    float lit = clamp(-(height(uSun*e)-height(-uSun*e))/(2.*e)*.062, -1., 1.);
    float shadow = clamp(-lit,0.,1.), shine = clamp(lit,0.,1.), damp = clamp(-height(vec2(0.)),0.,1.);
    a = max(max(shadow*.92, shine*.75), damp*.62);
    c = mix(uDark, uLight, clamp(.5+.5*(shine-shadow)-.35*damp, 0., 1.));
  }
  gl_FragColor = vec4(c, a*uShow);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The names of the lines, a b c along the near edge and 1 2 3 up the left one, as the records use them. */
export class Names {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shown = false;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        uniforms: {
          uInk: { value: null },
          uDown: { value: 2 },
          uSize: { value: 1 },
          uDark: { value: new THREE.Color() },
          uLight: { value: new THREE.Color() },
          uSun: { value: new THREE.Vector2(-0.8, -0.6) },
          uChalk: { value: 0 },
          uShow: { value: 0 },
        },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
  }

  setBoard({ cols, rows }: BoardSize) {
    const pitch = pitchOf({ cols, rows });
    const { size, off } = signs(pitch);
    const { uSize, uDown, uInk } = this.mesh.material.uniforms;
    const down = pitch < 1 ? Math.ceil(SIGNS.length / ACROSS) : 2;
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const put = (sign: string, x: number, z: number) => {
      const i = SIGNS.findIndex(([s]) => s === sign);
      const n = at.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        at.push(x + (u - 0.5) * size, 0.004, z - (v - 0.5) * size);
        uv.push(((i % ACROSS) + u) / ACROSS, 1 - (Math.floor(i / ACROSS) + 1 - v) / down);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const [x0, z1] = [(-(cols - 1) / 2) * pitch, ((rows - 1) / 2) * pitch];
    for (let c = 0; c < cols; c++) put(String.fromCharCode(97 + c), x0 + c * pitch, z1 + off);
    for (let r = 0; r < rows; r++) {
      const z = z1 - r * pitch;
      if (r > 8) put('1', x0 - off - TEN * size, z);
      put(String((r + 1) % 10), x0 - off, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    uSize.value = size / SIZE;
    if (uDown.value === down) return;
    uDown.value = down;
    uInk.value?.dispose();
    uInk.value = this.shown ? sheet(down) : null;
  }

  setLook(look: Look, sun: THREE.Vector3) {
    const u = this.mesh.material.uniforms;
    // By a lamp the ground is bright on one side and dark on the other, where only a scratch shows on both.
    const chalk = look.markLight && !look.dark;
    u.uDark.value.copy(look.markLight ? new THREE.Color('#1d0d05') : look.mark);
    u.uLight.value.copy(look.markLight ? look.mark : look.dust).lerp(new THREE.Color('#fff'), look.markLight ? 0 : 0.35);
    u.uChalk.value = chalk ? 1 : 0;
    u.uSun.value.set(sun.x, -sun.z).normalize();
  }

  show(on: boolean) {
    this.shown = on;
    const { uInk, uDown } = this.mesh.material.uniforms;
    if (on) uInk.value ??= sheet(uDown.value);
  }

  /** Returns true while something is still changing. */
  update(dt: number) {
    const k = this.mesh.material.uniforms.uShow;
    const to = this.shown ? 1 : 0;
    if (k.value === to) return false;
    k.value = this.shown ? Math.min(1, k.value + dt / 0.5) : Math.max(0, k.value - dt / 0.25);
    this.mesh.visible = k.value > 0;
    return true;
  }

  dispose() {
    this.mesh.material.uniforms.uInk.value?.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
