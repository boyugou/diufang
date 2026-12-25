import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit } from './kit';

/** Half the length of a shell, half its width, and how deep one valve is. */
const [LONG, WIDE, DEEP] = [0.8, 0.43, 0.2];
/** The oldest part, from which it has grown all round. */
const BEAK = { x: -0.25, z: -0.27 };

/** The edge of a valve: blunt in front, drawn out behind, straight along the hinge at -z. */
function edge(a: number) {
  const x = LONG * Math.cos(a) * (Math.cos(a) > 0 ? 1.04 : 0.96);
  const s = Math.sin(a);
  const z = WIDE * Math.sign(s) * Math.abs(s) ** 0.86 * (s < 0 ? 0.76 : 1) * (1 - 0.2 * Math.max(0, x / LONG) ** 1.5) + 0.03 * (x / LONG) ** 2;
  return { x, z };
}

/**
 * One valve lying on its back, the hollow side up, its hinge along z = 0. Its rows are the lines
 * in which it grew. `aShell`: how old that part is, 0 to 1, where round the edge, and 0 outside … 1 inside.
 */
function valve(kit: Kit): THREE.BufferGeometry {
  const [rings, sides] = [kit.fine(20, 8), kit.fine(60, 28)];
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const n = sides + 1;
  const deep = (s: number) => -DEEP * (1 - s ** 1.9) ** 0.86 - 0.005 * Math.sin(s * 34) * s;
  // The lines of growth keep their distance over the steep part, too.
  const way = [0];
  for (let i = 1; i <= 100; i++) way.push(way[i - 1] + Math.hypot(0.01 * 1.25 * WIDE, deep(i / 100) - deep((i - 1) / 100)));
  const grown = (s: number) => way[Math.round(s * 100)] / way[100];
  const row = (s: number, inner: number, thick: number) => {
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const o = edge(a);
      pos.push(BEAK.x + s * (o.x - BEAK.x), deep(s) + inner * thick, BEAK.z + s * (o.z - BEAK.z) + WIDE * 0.76);
      at.push(inner ? s : grown(s), a, inner);
    }
  };
  const all = 2 * rings + 1;
  for (let i = 0; i <= all; i++) {
    const inner = i > rings;
    const s = Math.sin(((inner ? all - i : i) / rings) * (Math.PI / 2));
    row(s * (inner ? 0.985 : 1), +inner, 0.018 + 0.05 * (1 - s) ** 0.5);
    if (i) for (let j = 1; j <= sides; j++) {
      const q = i * n + j;
      index.push(q - 1 - n, q - 1, q - n, q - n, q - 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShell', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return smooth(g, n);
}

/** Normals, and no seam where the first and the last column meet. */
function smooth(g: THREE.BufferGeometry, columns: number) {
  g.computeVertexNormals();
  const normal = g.attributes.normal;
  for (let i = 0; i < normal.count; i += columns) {
    const v = new THREE.Vector3().fromBufferAttribute(normal, i).add(new THREE.Vector3().fromBufferAttribute(normal, i + columns - 1)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    normal.setXYZ(i + columns - 1, v.x, v.y, v.z);
  }
  return g;
}

const mark = (g: THREE.BufferGeometry, v: number) => g.setAttribute('aHalf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1));
/** Puts it down in the middle, a little way into the sand. */
function settle(g: THREE.BufferGeometry, sunk: number) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  return g.translate(-(min.x + max.x) / 2, -min.y - sunk, -(min.z + max.z) / 2);
}

/** A river mussel that a heron has opened: both valves still hang together at the hinge. */
export function openMussel(kit: Kit): THREE.BufferGeometry {
  const a = mark(valve(kit), 0).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.07));
  const b = mark(valve(kit), 1).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.19));
  // the other valve is its image in a mirror
  b.scale(1, 1, -1);
  const i = b.index!.array;
  for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
  smooth(b, kit.fine(60, 28) + 1).rotateY(-0.05).translate(0.03, 0.02, -0.015);
  const g = mergeGeometries([a, b])!;
  a.dispose();
  b.dispose();
  return kit.keep(settle(g, 0.015));
}

/** A single valve lying the way the water leaves them: hollow side down. */
export function lostValve(kit: Kit): THREE.BufferGeometry {
  return kit.keep(settle(mark(valve(kit), 0).rotateX(Math.PI - 0.05).rotateZ(0.03), 0.06));
}

export function musselMaterial(kit: Kit) {
  return kit.surface({
    name: 'mussel',
    relief: true,
    vertexPars: 'attribute vec3 aShell; attribute float aHalf; varying vec3 vShell; varying float vHalf; varying vec3 vStand;',
    vertex: 'vShell = aShell; vHalf = aHalf; vStand = (modelMatrix*vec4(position, 1.)).xyz;',
    fragment: /* glsl */ `
      varying vec3 vShell; varying float vHalf; varying vec3 vStand;
      vec2 round_(){ return vec2(cos(vShell.y), sin(vShell.y)); }
      float relief(vec3 q){
        return vShell.z > .5 ? .0012*noise(q*9.) : .0030*noise(q*vec3(5.,16.,22.)) + .0012*noise(q*60.);
      }
      void surf(inout Surf s){
        float n = fbm(vQ*3.1 + vHalf*9.), f = noise(vQ*46.);
        float age = vShell.x;
        // outside: a brown skin with a line for every year, worn off to the chalk where the shell is oldest
        float lines = seen(fwidth(age)*58.), year = noise(vec3(age*13., round_()*.5)), fine_ = mix(.5, noise(vec3(age*58., round_()*.8)), lines);
        vec3 skin = mix(${rgb('#2b281b')}, ${rgb('#6b5f3c')}, smoothstep(.30,.72, .60*year+.40*fine_));
        skin *= 1.-.45*lines*smoothstep(.10,.03,abs(fine_-.5));
        skin = mix(skin, ${rgb('#4b5130')}, .35*smoothstep(.45,.7,n));
        skin = mix(skin, ${rgb('#b7aa92')}*(.72+.4*f), smoothstep(.03,-.03, age-.13+.22*(n-.5)+.07*(f-.5)));
        // inside: mother-of-pearl, whose colour depends on where it is seen from
        float turn = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        vec3 pearl = mix(${rgb('#e6dfd4')}, ${rgb('#d0c6bc')}, .8*n);
        pearl += .062*(.4+.6*smoothstep(.15,.7,age))*cos(6.2832*(vec3(.02,.36,.70) + 1.5*turn + 1.1*age + .55*n));
        vec2 front = (vQ.xz-vec2(-.50, 0.))*vec2(1.,1.5), back = (vQ.xz-vec2(.40, 0.))*vec2(1.,1.4);
        float scar = min(length(vec2(front.x, abs(front.y)-.30)), length(vec2(back.x, abs(back.y)-.30)));
        pearl *= 1.-.10*smoothstep(.135,.115,scar)+.05*smoothstep(.02,.0,abs(scar-.13));
        pearl *= 1.-.07*smoothstep(.02,.0,abs(age-.80-.02*n));
        pearl = mix(pearl, ${rgb('#6f6142')}, smoothstep(.945,.975, age+.012*n));
        s.colour = mix(skin, pearl, step(.5, vShell.z));
        s.rough = vShell.z > .5 ? mix(.22, .36, n) : mix(.42, .62, f);
        // a spoonful of silt has stayed in the lower of the two
        float bed = smoothstep(.0,.10, .16*n + .06*f + .30*vHalf - age)*step(.5,vShell.z);
        s.colour = mix(s.colour, ${rgb('#b3a68c')}*(.88+.24*f), bed);
        s.rough = mix(s.rough, .95, bed);
        // and the wind has blown some against its foot
        float foot = 1.-smoothstep(.0,.035, vStand.y-.03*n);
        s.colour = mix(s.colour, ${rgb('#a89b84')}*(.85+.3*f), .85*foot);
        s.rough = mix(s.rough, .95, foot);
        s.open = vShell.z > .5 ? .72+.28*smoothstep(.2,.9,age) : .55+.45*smoothstep(.0,.25,vStand.y);
      }`,
  });
}
