import * as THREE from 'three';
import { AHEAD, join, NEAR, type Rect } from './painter';
import { BEYOND, groundMaterial, type View } from './view';

const ROUND: Rect = { x0: -NEAR, z0: AHEAD - NEAR, x1: NEAR, z1: AHEAD + NEAR };
/** Where the near picture goes over into the far one. */
const SEAM = [NEAR - 1, NEAR - 0.1];
const FAR = 70;
/** Only the eye that takes the picture sees this layer. */
export const LAYER = 1;

interface Sheet {
  t: THREE.WebGLRenderTarget;
  area: Rect;
  eye: THREE.OrthographicCamera;
}

function sheet(width: number, area: Rect): Sheet {
  const [w, d] = [area.x1 - area.x0, area.z1 - area.z0];
  const t = new THREE.WebGLRenderTarget(width, Math.round((width * d) / w), {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    anisotropy: 4,
  });
  t.scissorTest = true;
  const eye = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 30);
  eye.position.set((area.x0 + area.x1) / 2, 20, (area.z0 + area.z1) / 2);
  eye.up.set(0, 0, -1);
  eye.lookAt(eye.position.x, 0, eye.position.z);
  eye.layers.set(LAYER);
  return { t, area, eye };
}

/** A flat piece of ground with everything the material of the table asks for as well. */
function flat(r: Rect): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const at = [r.x0, r.z0, r.x0, r.z1, r.x1, r.z0, r.x1, r.z1];
  g.setAttribute('lay', new THREE.Float32BufferAttribute(at, 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap((i) => [at[2 * i], 0, at[2 * i + 1]]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  return g;
}

/** Three kinds of ground in one mesh: seen in the near picture, in both, or in the far one. */
function rings(): THREE.BufferGeometry {
  const at = [-FAR, -SEAM[1], -SEAM[0], SEAM[0], SEAM[1], FAR];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap((z) => at.flatMap((x) => [x, 0, z + AHEAD])), 3));
  const parts: number[][] = [[], [], []];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    const a = j * 6 + i;
    const out = Math.max(Math.abs(i - 2), Math.abs(j - 2));
    parts[out].push(a, a + 6, a + 1, a + 1, a + 6, a + 7);
  }
  g.setIndex(parts.flat());
  let from = 0;
  parts.forEach((p, i) => {
    g.addGroup(from, p.length, i);
    from += p.length;
  });
  return g;
}

const VERT = /* glsl */ `
varying vec2 vNear, vFar;
void main() {
  vNear = vec2(position.x + ${NEAR}., ${NEAR + AHEAD} - position.z) / ${2 * NEAR}.;
  vFar = vec2(position.x - ${BEYOND.x0.toFixed(1)}, ${BEYOND.z1.toFixed(1)} - position.z) / vec2(${BEYOND.x1 - BEYOND.x0}., ${BEYOND.z1 - BEYOND.z0}.);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D tNear, tFar;
uniform float uGlow;
varying vec2 vNear, vFar;
void main() {
  #if SHOWS == 0
  gl_FragColor = texture2D(tNear, vNear);
  #elif SHOWS == 2
  gl_FragColor = texture2D(tFar, vFar);
  #else
  vec2 p = abs(vNear * ${2 * NEAR}. - ${NEAR}.);
  gl_FragColor = mix(texture2D(tNear, vNear), texture2D(tFar, vFar), smoothstep(${SEAM[0].toFixed(1)}, ${SEAM[1].toFixed(1)}, max(p.x, p.y)));
  #endif
  gl_FragColor.rgb *= uGlow;
}
`;

/**
 * The ground for slow machines: a photograph. Light, leaf shade, shadows and haze are worked
 * out once, seen from straight above, and after that only where something has moved. On the
 * screen the ground then costs one look into a texture.
 */
export class Plate {
  /** Shows the open ground. */
  readonly floor: THREE.Mesh | null;
  /** Shows the part round the board; for the top of the table. */
  readonly top: THREE.ShaderMaterial;
  private sheets: Sheet[];
  private lit: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private views: THREE.ShaderMaterial[];
  private changed: Rect | null = BEYOND;
  private glow = { value: 1 };

  constructor(
    private renderer: THREE.WebGLRenderer,
    view: View,
    slab: boolean,
    material = groundMaterial(view, { slab, plate: true }),
  ) {
    this.sheets = [sheet(1536, ROUND), ...(slab ? [] : [sheet(1536, BEYOND)])];
    this.lit = new THREE.Mesh(flat(slab ? ROUND : BEYOND), material);
    this.lit.receiveShadow = true;
    this.lit.frustumCulled = false;
    this.lit.layers.set(LAYER);
    const [tNear, tFar] = [0, 1].map((i) => ({ value: this.sheets[i]?.t.texture ?? null }));
    this.views = (slab ? [0] : [0, 1, 2]).map(
      (shows) => new THREE.ShaderMaterial({ uniforms: { tNear, tFar, uGlow: this.glow }, defines: { SHOWS: shows }, vertexShader: VERT, fragmentShader: FRAG, toneMapped: false }),
    );
    this.top = this.views[0];
    this.floor = slab ? null : new THREE.Mesh(rings(), this.views);
  }

  /** How brightly a flame burns at the moment, compared with what is in the picture. */
  flicker(k: number) {
    // The picture is no longer light but colour, in which a change of light shows less than half as much.
    this.glow.value = 1 + 0.4 * (k - 1);
  }

  /** Starts building the program that takes the picture; those that show it are built with the scene. */
  compile(scene: THREE.Scene) {
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.sheets[0].t);
    this.renderer.compile(this.lit, this.sheets[0].eye, scene);
    this.renderer.setRenderTarget(old);
  }

  /** Something looks different here; without a place, everywhere. */
  touch(r: Rect = BEYOND) {
    this.changed = join(this.changed, r);
  }

  /** Takes the picture again wherever something has changed. Says whether anything had. */
  develop(scene: THREE.Scene): boolean {
    const r = this.renderer;
    const c = this.changed;
    if (!c) return false;
    this.changed = null;
    const old = { t: r.getRenderTarget(), clear: r.autoClear };
    r.autoClear = false;
    scene.add(this.lit);
    for (const { t, area, eye } of this.sheets) {
      if (area === BEYOND && Math.max(-c.x0, AHEAD - c.z0, c.x1, c.z1 - AHEAD) < SEAM[0]) continue;
      const [kx, kz] = [t.width / (area.x1 - area.x0), t.height / (area.z1 - area.z0)];
      const x = Math.max(0, Math.floor((c.x0 - area.x0) * kx));
      const y = Math.max(0, Math.floor((area.z1 - c.z1) * kz));
      const [w, h] = [Math.min(t.width, Math.ceil((c.x1 - area.x0) * kx)) - x, Math.min(t.height, Math.ceil((area.z1 - c.z0) * kz)) - y];
      if (w <= 0 || h <= 0) continue;
      t.scissor.set(x, y, w, h);
      r.setRenderTarget(t);
      r.render(scene, eye);
    }
    scene.remove(this.lit);
    r.setRenderTarget(old.t);
    r.autoClear = old.clear;
    return true;
  }

  dispose() {
    for (const s of this.sheets) s.t.dispose();
    for (const m of [...this.views, this.lit.material]) m.dispose();
    this.lit.geometry.dispose();
    this.floor?.geometry.dispose();
  }
}
