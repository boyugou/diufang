import * as THREE from 'three';
import { rest, rgb, type Kit, type Rand } from './kit';
import { field } from './layout';

const R = 0.1;

/** A stub of chalk lying along x: snapped off at one end, worn to a slant by writing at the other. */
export function chalkStub(kit: Kit, length: number, rand: Rand): THREE.BufferGeometry {
  const sides = kit.fine(36);
  const pos: number[] = [];
  const index: number[] = [];
  const phase = [rand.next() * 6, rand.next() * 6, rand.next() * 6];
  const tilt = rand.range(0.25, 0.5) * rand.sign();
  // where the two ends are, at a point of the round section
  const snapped = (y: number, z: number) => -length / 2 + tilt * y + 0.035 * (field(y * 26 + phase[0], z * 26 + phase[1]) - 0.5) + 0.016 * (field(y * 70 + phase[2], z * 70) - 0.5);
  const worn = (y: number, z: number) => {
    const facet = Math.max(0, y + 0.045 + 0.25 * z) * 1.35;
    const second = Math.max(0, z - 0.05 - 0.4 * y) * 1.1;
    return length / 2 - Math.hypot(facet, second) - 0.35 * Math.max(0, Math.hypot(y, z) - R * 0.82);
  };
  const ring = (radius: number, x: (y: number, z: number) => number) => {
    const first = pos.length / 3;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const [y, z] = [Math.cos(a) * radius, Math.sin(a) * radius];
      pos.push(x(y, z), y, z);
    }
    return first;
  };
  const join = (a: number, b: number) => {
    for (let j = 0; j < sides; j++) {
      const n = (j + 1) % sides;
      index.push(a + j, a + n, b + j, a + n, b + n, b + j);
    }
  };
  const rows = kit.fine(14);
  let last = -1;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const edge = i === 0 || i === rows ? 0.965 : 1;
    const dents = 1 + 0.012 * Math.sin(t * 9 + phase[0]) - 0.07 * t;
    const at = ring(R * edge * dents, (y, z) => THREE.MathUtils.lerp(snapped(y, z), worn(y, z), t));
    if (last >= 0) join(last, at);
    last = at;
  }
  // the ends have rims of their own, so that their edges stay crisp
  const rings = kit.light ? [1, 0.55] : [1, 0.86, 0.7, 0.54, 0.38, 0.2];
  for (const [end, x] of [[0, snapped], [1, worn]] as const) {
    const size = R * 0.965 * (end ? 0.93 : 1);
    let outer = -1;
    for (const k of rings) {
      const at = ring(size * k, x);
      if (outer >= 0) end ? join(outer, at) : join(at, outer);
      outer = at;
    }
    pos.push(x(0, 0), 0, 0);
    const hub = pos.length / 3 - 1;
    for (let j = 0; j < sides; j++) index.push(hub, ...(end ? [outer + j, outer + ((j + 1) % sides)] : [outer + ((j + 1) % sides), outer + j]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return rest(g, 0.3);
}

export function chalkMaterial(kit: Kit) {
  return kit.surface({
    name: 'chalk',
    relief: true,
    fragment: /* glsl */ `
      // turned in a mould, so there are faint lines along it, and grain
      float relief(vec3 q){ return .0010*noise(q*vec3(9.,60.,60.)) + .0016*noise(q*85.) + .0012*noise(q*170.); }
      void surf(inout Surf s){
        float n = fbm(vQ*7.), f = noise(vQ*95.);
        vec3 c = mix(${rgb('#f3f1ea')}, ${rgb('#dfdbd0')}, n);
        // fingers, and the ground it rolled over
        c = mix(c, ${rgb('#a89a86')}, .45*smoothstep(.52,.78,fbm(vQ*vec3(4.,9.,9.)+3.)));
        s.colour = c*(.86+.2*f); s.rough = 1.;
      }`,
  });
}

/** Powder that came off where a stub was dropped, and a smear where somebody wiped it. The patch is 2 × 2. */
export function chalkDust(kit: Kit): THREE.Mesh {
  const m = kit.surface(
    {
      name: 'chalk-dust',
      decal: true,
      fragment: /* glsl */ `
        void surf(inout Surf s){
          vec2 p = vQ.xz;
          float n = fbm(vec3(p*3.2, 1.)), f = fbm(vec3(p*21., 2.)), g = noise(vec3(p*120., 3.));
          float fall = smoothstep(.70, .0, length(p-vec2(-.22,.05))+.6*(n-.5));
          vec2 q = mat2(.93,.37,-.37,.93)*(p-vec2(.26,-.10));
          float drag = noise(vec3(q.x*2.2, q.y*44., 5.));
          float smear = smoothstep(.62,.2,abs(q.x))*smoothstep(.21,.08,abs(q.y+.05*sin(q.x*5.)))*smoothstep(.25,.75,drag+.3*(f-.5));
          float d = fall*(.30+.70*smoothstep(.35,.70,f))*(.6+.6*g) + .45*smear*(.6+.6*g);
          s.colour = ${rgb('#efece4')}; s.rough = 1.;
          s.alpha = .85*saturate(d)*smoothstep(1.,.7,length(p));
        }`,
    },
    { transparent: true, depthWrite: false },
  );
  const mesh = kit.mesh(kit.keep(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), m);
  mesh.castShadow = false;
  mesh.renderOrder = 1;
  return mesh;
}
