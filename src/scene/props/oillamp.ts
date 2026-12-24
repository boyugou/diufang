import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { profile, turned } from './crockery';
import { GLSL_FIRELIGHT, type Flame } from './flame';
import { rgb, type Kit } from './kit';
import { tube } from './tube';

type P = [number, number];
const DISH: P[] = [
  [0, 0.075], [0.25, 0.07], [0.3, 0.05], [0.315, 0.008], [0.33, 0], [0.4, 0], [0.415, 0.012], [0.42, 0.085], [0.46, 0.12],
  [0.6, 0.2], [0.7, 0.32], [0.745, 0.435], [0.752, 0.47], [0.738, 0.495], [0.712, 0.488], [0.695, 0.45], [0.655, 0.35], [0.555, 0.25], [0.36, 0.185], [0, 0.165],
];
const OIL = 0.385;
/** The spout points along +x. The wick lies in it and turns up at its tip. */
const WICK = new THREE.Vector3(0.9, 0.62, 0);

const IN_WORLD = { vertexPars: 'varying vec3 vAt, vTo;', vertex: 'vAt = (modelMatrix*vec4(position, 1.)).xyz; vTo = mat3(modelMatrix)*normal;' };

/** Black-glazed dish lamp, the kind every kiln north of the Wei once made: spout, thumb lug, oil and a cotton wick. */
export function oilLamp(kit: Kit, fire: Flame) {
  const dish = turned(kit, profile(DISH), 0.006);
  // Pinch the rim out into a spout while the clay is still soft.
  const p = dish.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const high = THREE.MathUtils.smoothstep(y, 0.16, 0.48);
    const lip = Math.exp(-Math.pow(a / 0.2, 2)) * high;
    const waist = Math.exp(-Math.pow((Math.abs(a) - 0.42) / 0.16, 2)) * high;
    const r = Math.hypot(x, z);
    const k = r > 0.3 ? 1 + (0.25 * lip - 0.045 * waist) * THREE.MathUtils.smoothstep(r, 0.3, 0.6) : 1;
    p.setXYZ(i, x * k, y - 0.02 * lip, z * k);
  }
  dish.computeVertexNormals();
  const lug = tube(
    [[-0.66, 0.44], [-0.78, 0.475], [-0.92, 0.485], [-1.0, 0.44], [-0.98, 0.36], [-0.88, 0.31], [-0.76, 0.3], [-0.64, 0.31]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    { steps: kit.fine(26), sides: kit.fine(12), radius: (t, a) => 0.05 * (1 + 0.7 * Math.pow(Math.abs(t * 2 - 1), 5)) * (1 + 0.35 * Math.abs(Math.sin(a))) },
  );
  const body = kit.keep(mergeGeometries([dish, lug])!);
  dish.dispose();
  lug.dispose();

  const glaze = kit.surface({
    name: 'blackware',
    relief: !kit.light,
    uniforms: fire.uniforms,
    vertexPars: `attribute vec2 aRound; varying vec2 vRound; ${IN_WORLD.vertexPars}`,
    vertex: `vRound = aRound; ${IN_WORLD.vertex}`,
    fragment: /* glsl */ `
      varying vec2 vRound; varying vec3 vAt, vTo;
      ${GLSL_FIRELIGHT}
      // the glaze stopped in a thick wavy roll above the foot
      float hem(vec3 q){ float a = atan(q.z, q.x); return .185 + .035*noise(vec3(cos(a)*2.2, sin(a)*2.2, 3.)) + .02*noise(vec3(cos(a)*6., sin(a)*6., 9.)); }
      float relief(vec3 q){
        float d = q.y-hem(q), turns = sin(6.2832*(q.y*15.+atan(q.z,q.x)/6.2832));
        bool out_ = length(q.xz) > .3 && vRound.y < .62;
        return (out_ ? .012*smoothstep(-.004,.012,d)*(1.+.8*exp(-d*d*900.)) : 0.) + .0016*turns*seen(15.*fwidth(q.y)) + .004*noise(q*5.) + .001*noise(q*40.);
      }
      void surf(inout Surf s){
        bool lug = vQ.x < -.76, out_ = vRound.y < .62 || lug;
        float n = fbm(vQ*4.), f = noise(vQ*38.), r = length(vQ.xz);
        vec2 way = vQ.xz/max(r, 1e-3);
        vec3 c = mix(${rgb('#0f0c0a')}, ${rgb('#1d1511')}, n);
        // iron comes through where the glaze ran thin: a rusty rim, and fine streaks drawn down from it
        float hair = noise(vec3(way*37., vQ.y*4.))*.5 + noise(vec3(way*88., vQ.y*7.))*.5;
        float fur = smoothstep(.38,.80,hair)*smoothstep(.24,.48,vQ.y-.12*noise(vec3(way*9., 4.)));
        c = mix(c, ${rgb('#3a2519')}, .45*fur);
        c = mix(c, ${rgb('#6b4229')}, smoothstep(.462,.492,vQ.y+.012*(hair-.5))*(.6+.4*n));
        float bare = out_ && !lug ? 1.-smoothstep(-.003,.004,vQ.y-hem(vQ)) : 0.;
        c = mix(c, mix(${rgb('#a88a68')}, ${rgb('#7c6047')}, n)*(.85+.3*f), bare);
        // soot round the spout, and oil that crept over the lip
        float soot = smoothstep(.34,.04,length(vQ-vec3(.93,.5,0.)))*(.6+.5*n);
        c = mix(c, vec3(.006), .85*saturate(soot));
        s.colour = c;
        s.rough = mix(.14+.10*n+.3*smoothstep(.2,.8,soot), .95, bare);
        s.open = out_ ? mix(.10,1.,smoothstep(.02,.44,vQ.y)) : mix(.6,1.,smoothstep(.2,.48,vQ.y));
        s.glow = firelight(vAt, normalize(vTo), toEye(vViewPosition), c, s.rough, 1.-bare);
      }`,
  });

  const oil = kit.surface({
    name: 'oil',
    uniforms: fire.uniforms,
    vertexPars: 'varying vec3 vAt, vOut;',
    vertex: 'vAt = (modelMatrix*vec4(position, 1.)).xyz; vOut = mat3(modelMatrix)*position/.668;',
    fragment: /* glsl */ `
      varying vec3 vAt, vOut;
      ${GLSL_FIRELIGHT}
      void surf(inout Surf s){
        float r = length(vQ.xz), depth = .2*max(1.-r*r*1.9, 0.);
        // black glaze seen through a finger of oil, which climbs a little where it meets the clay
        s.colour = ${rgb('#201b16')}*exp(-depth*vec3(5.,6.,8.));
        s.rough = .05;
        vec3 n = normalize(vec3(0.,1.,0.) - vOut*.9*smoothstep(.60,.668,r));
        vec3 l = uFire-vAt;
        // light that went into the oil under the flame, and comes out amber
        s.glow = firelight(vAt, n, toEye(vViewPosition), s.colour*3., .12, 1.) + uGlow*vec3(.15,.058,.011)*exp(-dot(l.xz, l.xz)*6.5);
      }`,
  });
  const pool = kit.mesh(kit.keep(new THREE.CircleGeometry(0.668, kit.fine(48)).rotateX(-Math.PI / 2)), oil);
  pool.position.y = OIL;
  pool.castShadow = false;

  const cord = tube(
    [[0.08, 0.26, 0.2], [0.36, 0.33, 0.12], [0.6, 0.43, 0.03], [0.76, 0.492, 0], [0.86, 0.525, 0], [0.895, 0.56, 0], [WICK.x, WICK.y, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    // three plies laid round each other, burnt down to a point
    { steps: kit.fine(90), sides: kit.fine(10), radius: (t, a) => (0.021 + 0.006 * Math.abs(Math.sin(1.5 * a - t * 84))) * (t > 0.88 ? 1 - (t - 0.88) * 5 : 1) },
  );
  const cotton = kit.surface({
    name: 'wick',
    relief: !kit.light,
    uniforms: fire.uniforms,
    ...IN_WORLD,
    fragment: /* glsl */ `
      varying vec3 vAt, vTo; uniform float uFlame;
      ${GLSL_FIRELIGHT}
      float relief(vec3 q){ return .0035*noise(q*vec3(60.,150.,150.)); }
      void surf(inout Surf s){
        float n = noise(vQ*46.), burnt = smoothstep(.74,.83,vQ.x+.03*n);
        s.colour = mix(mix(${rgb('#8d7a58')}, ${rgb('#5a472c')}, n), vec3(.006), burnt);
        s.rough = .45+.4*burnt;
        s.glow = .5*firelight(vAt, normalize(vTo), toEye(vViewPosition), s.colour, s.rough, 1.-burnt);
        s.glow += vec3(1.,.16,.015)*smoothstep(.575,.612,vQ.y+.012*n)*(.25+.5*noise(vec3(vQ.xy*30., uFlame*.7)));
      }`,
  });
  const thread = kit.mesh(kit.keep(cord), cotton);
  thread.castShadow = false;
  const object = new THREE.Group();
  object.add(kit.mesh(body, glaze), pool, thread, fire.object);
  return { object, wick: WICK, radius: 0.98, foot: 0.41 };
}
