import * as THREE from 'three';
import { profile, turned } from './crockery';
import { GLSL_FOLIAGE } from './foliage';
import { rgb, type Kit } from './kit';

type P = [number, number];
const CUP: P[] = [
  [0, 0.1], [0.32, 0.095], [0.37, 0.07], [0.383, 0.01], [0.395, 0], [0.45, 0], [0.463, 0.012], [0.455, 0.1], [0.5, 0.15], [0.68, 0.27], [0.8, 0.46],
  [0.855, 0.66], [0.885, 0.82], [0.93, 0.93], [0.95, 0.967], [0.942, 0.984], [0.918, 0.97], [0.872, 0.86], [0.83, 0.66], [0.772, 0.47], [0.65, 0.3], [0.45, 0.2], [0.2, 0.165], [0, 0.16],
];
const LID: P[] = [
  [0, 0.2], [0.3, 0.19], [0.6, 0.115], [0.78, 0.028], [0.832, -0.006], [0.85, 0], [0.853, 0.016], [0.8, 0.062], [0.62, 0.168], [0.37, 0.245], [0.312, 0.262],
  [0.312, 0.31], [0.318, 0.336], [0.3, 0.352], [0.275, 0.338], [0.262, 0.285], [0.2, 0.266], [0, 0.262],
];
const TEA = 0.66;

/**
 * Lidded bowl in the olive celadon of the Yaozhou kilns: petals cut into the clay
 * with a slanting knife, the glaze pooled dark in the cuts and thin on the edges. The lid has
 * been pushed back; steam leaves by the `gap` in front.
 */
export function teaBowl(kit: Kit) {
  const pot = (points: P[], kind: number) => {
    const g = kit.keep(turned(kit, profile(points), 0.003));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(kind), 1));
    return kit.mesh(g, glaze);
  };
  const glaze = kit.surface({
    name: 'celadon',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec2 aRound; attribute float aKind; varying vec2 vRound; varying float vKind;',
    vertex: 'vRound = aRound; vKind = aKind;',
    fragment: /* glsl */ `
      varying vec2 vRound; varying float vKind;
      // distance outside the outline of one pointed petal: x across it, y from its root (0) to its tip (1)
      float petal(vec2 p){ return abs(p.x) - .485*pow(max(cos(1.5708*p.y), 0.), .62)*step(p.y, 1.) + 3.*max(p.y-1., 0.); }
      // Height of the carving: below 0 in the cuts, up to 1 on a petal's back.
      float carving(vec3 q){
        float r = length(q.xz), a = atan(q.z, q.x)/6.2832, n, y;
        bool lid = vKind > .5;
        if(lid){ n = 14.; y = (r-.33)/.47; } else { n = 12.; y = (q.y-.15)/.66; }
        if((lid ? vRound.y < .42 : vRound.y > .60) || y < 0. || y > 1.16) return 0.;
        vec2 f = vec2(fract(a*n)-.5, y*1.12), b = vec2(fract(a*n+.5)-.5, y);
        // no edge may be much sharper than a pixel
        float soft = max(.03, .0013*length(vViewPosition)*n/6.2832/max(r, .3));
        float df = petal(f), db = petal(b);
        // the knife leant outwards: steep on the petal's side, a long slope away from it
        float back = mix(-.75*smoothstep(.13, .02, db), .12+.3*smoothstep(0., -.3, db), smoothstep(soft, -soft, db));
        float rib = .10*smoothstep(.05, .0, abs(f.x))*smoothstep(1.0,.6,f.y);
        float front = .5+.4*smoothstep(0., -.3, df) + rib;
        return mix(back-.9*smoothstep(.14, .02, df)*(1.+min(back, 0.)), front, smoothstep(soft, -soft, df))*smoothstep(0., .06, y);
      }
      float relief(vec3 q){
        #ifdef LIGHT
          return .0115*carving(q);
        #endif
        float turns = sin(6.2832*(q.y*11. + atan(q.z,q.x)/6.2832));
        return .0115*carving(q) + .0009*turns*seen(11.*fwidth(q.y)) + .0035*noise(q*4.) + .0007*noise(q*27.);
      }
      void surf(inout Surf s){
        float r = length(vQ.xz), n = fbm(vQ*3.), h = carving(vQ);
        bool lid = vKind > .5, inside = !lid && vRound.y > .60;
        float edge = lid ? max(smoothstep(.82, .85, r), smoothstep(.325,.348,vQ.y)) : smoothstep(.945, .98, vQ.y);
        // it ran down while it was molten, and drew back from every edge
        float low = lid ? smoothstep(.55,.80,r) : smoothstep(.55,.12,vQ.y);
        float thick = 1.02 - .30*h + .34*low + .24*(n-.5) - .78*edge;
        if(inside) thick = mix(.95 + .5*smoothstep(.9,.3,vQ.y), .3, edge);
        vec3 clay = mix(${rgb('#cbc9bb')}, ${rgb('#b9b5a4')}, n);
        vec3 c = clay*exp(-max(thick, .08)*vec3(1.06,.86,1.22));
        c = mix(c, ${rgb('#a88a5c')}, .55*edge*(.6+.6*n));
        // hung with tiny bubbles
        c *= 1.+.10*(noise(vQ*70.)-.5)*seen(70.*fwidth(vQ.y));
        // bare foot, burnt ginger where the fire touched the clay
        float bare = !lid && !inside ? 1.-smoothstep(.018,.030, vQ.y+.01*noise(vec3(vQ.xz*9., 1.))) : 0.;
        c = mix(c, ${rgb('#a5714a')}*(.75+.5*n), bare);
        s.colour = c;
        s.rough = mix(.13+.10*n, .9, bare);
        s.open = lid ? 1. : inside ? mix(.35,1.,smoothstep(.55,.98,vQ.y)) : mix(.45,1.,smoothstep(0.,.5,vQ.y));
      }`,
  });

  const object = new THREE.Group();
  const lid = pot(LID, 1);
  lid.position.set(0.02, 0.9, -0.33);
  lid.rotation.set(0.045, 0.7, 0.012, 'XYZ');

  const reach = 0.832;
  const brew = kit.surface({
    name: 'brew',
    relief: !kit.light,
    fragment: /* glsl */ `
      ${GLSL_FOLIAGE}
      float relief(vec3 q){ return .03*exp(-(${reach.toFixed(3)}-length(q.xz))/.02) + .0006*noise(q*2.2); }
      void surf(inout Surf s){
        vec3 view = toEye(vViewPosition);
        float r = length(vQ.xz), depth = mix(.46, .10, pow(r/${reach.toFixed(3)}, 4.));
        // unfurled leaves standing in the dark of the bowl
        float leaf = 0.;
        for(int i=0;i<13;i++){
          float k = float(i), t = hash1(k+8.)*6.28; vec2 at = (hash22(vec2(k, 3.))-.5)*1.45;
          vec2 e = mat2(cos(t), -sin(t), sin(t), cos(t))*(vQ.xz-at-view.xz*.12*hash1(k+2.)); e.y += e.x*e.x*(hash1(k)-.5)*3.;
          leaf = max(leaf, (.4+.6*hash1(k+5.))*smoothstep(.02, -.02, length(e*vec2(.26+.2*hash1(k+4.), 1.)) - .034));
        }
        vec3 c = ${rgb('#666a50')}*exp(-depth*vec3(1.7, 2.1, 4.6)*(1.+1./max(view.y, .3)));
        s.colour = mix(c, ${rgb('#39431f')}, .75*leaf);
        s.rough = .06; s.open = .5;
        vec3 up = reflect(-view, vec3(0.,1.,0.));
        s.glow = (.02+.98*pow(1.-saturate(view.y), 5.))*overhead(up, vQ.xz, vec3(.66,.7,.72))*step(0., up.z+.2);
      }`,
  });
  const tea = kit.mesh(kit.keep(new THREE.CircleGeometry(reach, kit.fine(64)).rotateX(-Math.PI / 2)), brew);
  tea.position.y = TEA;
  tea.castShadow = false;
  object.add(pot(CUP, 0), lid, tea);
  return { object, radius: 0.95, foot: 0.46, gap: new THREE.Vector3(0.05, 0.72, 0.62) };
}
