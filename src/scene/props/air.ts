import * as THREE from 'three';
import { ORDER, Rand, rgb, type Kit, type Part } from './kit';
import type { Layout, Spot } from './layout';

/** Copies of one quad that carry four random numbers each and find their own place in the shader. */
function swarm(kit: Kit, material: THREE.Material, n: number, seed: number) {
  const g = kit.keep(new THREE.InstancedBufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = new Rand(seed);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r.next()), 4));
  g.instanceCount = n;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** Turns the quad towards the eye; everything after it works in the plane of the picture. */
const FACING = /* glsl */ `vec3 facing(vec3 p){ return (vec4(p, 0.)*viewMatrix).xyz; }`;

/** Dust hanging in the air. It is lit like everything else, so it shows only where the sun gets through. */
export function motes(kit: Kit, n: number, colour: string): Part {
  const uTime = { value: 0 };
  const uBox = { value: new THREE.Vector3(9, 5, 8) };
  const m = kit.surface(
    {
      name: 'motes',
      uniforms: { uTime, uBox },
      vertexPars: /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; varying float vFade; ${FACING}`,
      vertex: /* glsl */ `
        float slow = uTime*(.02+.03*aSeed.w);
        vec3 at = fract(aSeed.xyz + vec3(slow, -.35*slow, .3*slow*(aSeed.w-.5)));
        vFade = smoothstep(0.,.12,at.y)*smoothstep(1.,.8,at.y)*(.35+.65*aSeed.w)*(.7+.3*sin(uTime*(.6+aSeed.x)+aSeed.y*40.));
        at = (at*2.-1.)*uBox; at.y = (at.y+uBox.y)*.5+.25;
        at += .22*vec3(sin(uTime*.31+aSeed.y*30.), sin(uTime*.23+aSeed.z*30.), cos(uTime*.27+aSeed.x*30.));
        float size = mix(.010, .022, aSeed.w*aSeed.w);
        // close to the eye they melt away instead of growing into discs
        vFade *= smoothstep(4., 9., length((viewMatrix*vec4(at, 1.)).xyz));
        transformed = at + facing(position*size);`,
      fragment: /* glsl */ `
        varying float vFade;
        void surf(inout Surf s){
          float d = length(vQ.xy);
          s.colour = ${rgb(colour)}*1.7; s.rough = 1.; s.open = 0.;
          s.alpha = vFade*pow(max(1.-d, 0.), 1.4);
        }`,
    },
    { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false },
  );
  const mesh = swarm(kit, m, n, 71);
  mesh.receiveShadow = true;
  mesh.renderOrder = 6;
  return {
    object: mesh,
    place(l) {
      uBox.value.set(l.clear.x + 3, 5, l.clear.z + 4);
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}

/**
 * Snow coming down in calm layers. Close to the ground each flake is met by its shadow,
 * which is what tells the eye how high it is.
 */
export function snowfall(kit: Kit, n: number): Part {
  const uTime = { value: 0 };
  const uBox = { value: new THREE.Vector3() };
  const drift = /* glsl */ `
    attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; varying float vFade; varying vec2 vSpin; ${FACING}
    vec3 flake(){
      float pace = mix(.085, .16, aSeed.w);
      vec3 at = fract(aSeed.xyz + vec3(.012*uTime, -pace*uTime, .005*uTime));
      at = vec3((at.x*2.-1.)*uBox.x, at.y*uBox.y, mix(-uBox.z*1.5, uBox.z, at.z));
      float w = uTime*(.35+.4*aSeed.x);
      return at + .32*vec3(sin(w+aSeed.y*40.), 0., cos(w*.8+aSeed.x*40.)) + .1*vec3(sin(w*2.7+aSeed.z*30.), 0., 0.);
    }`;
  const flakes = kit.surface(
    {
      name: 'flakes',
      uniforms: { uTime, uBox },
      vertexPars: drift,
      vertex: /* glsl */ `
        vec3 at = flake();
        float size = mix(.034, .076, aSeed.w*aSeed.w);
        float away = length((viewMatrix*vec4(at, 1.)).xyz);
        // a flake near the eye is out of focus: larger, softer, fainter
        float blur = 1.+2.*smoothstep(8., 2.5, away);
        vFade = smoothstep(1.2, 3.5, away)*pow(blur, -1.4)*smoothstep(uBox.y, uBox.y*.8, at.y)*smoothstep(0., .05, at.y);
        float a = aSeed.x*6.3+uTime*(aSeed.y-.5); vSpin = vec2(cos(a), sin(a));
        transformed = at + facing(position*size*blur);`,
      fragment: /* glsl */ `
        varying float vFade; varying vec2 vSpin;
        void surf(inout Surf s){
          // a clump of crystals: a few soft lumps that hang together
          vec2 q = vQ.xy; float lump = 0.;
          for(int i=0; i<3; i++){ float a = float(i)*2.1+vSpin.x*5.; vec2 e = q-.34*vec2(cos(a), sin(a))*(.6+.4*sin(vSpin.y*7.+float(i)*2.)); lump += exp(-dot(e, e)*6.5); }
          // tumbling, it shows now its lit side and now its shaded one; only so can it be seen against the snow
          s.colour = mix(vec3(.60,.69,.84), vec3(.98,.99,1.), smoothstep(-.8,.5,vSpin.x)); s.rough = 1.;
          s.alpha = .95*vFade*smoothstep(.12, 1.05, lump)*smoothstep(1., .8, length(q));
        }`,
    },
    { transparent: true, depthWrite: false },
  );
  const shadows = kit.keep(
    new THREE.ShaderMaterial({
      uniforms: { uTime, uBox },
      vertexShader: /* glsl */ `varying vec2 vP; ${drift}
        void main(){
          vP = position.xy; vec3 at = flake(); float h = at.y;
          vFade = smoothstep(1.4, .0, h)*smoothstep(0., .05, h);
          vec4 mv = viewMatrix*vec4(at.x+h*.35, .0, at.z+h*.2, 1.); vec3 lift = normalize(mv.xyz)*.05;
          gl_Position = projectionMatrix*(viewMatrix*vec4(vec3(at.x+h*.35, 0., at.z+h*.2) + vec3(position.x, 0., position.y)*(mix(.02,.045,aSeed.w)*(1.+2.*h)), 1.) - vec4(lift, 0.));
        }`,
      fragmentShader: /* glsl */ `varying vec2 vP; varying float vFade; void main(){ float d = 1.-min(1., length(vP)); gl_FragColor = vec4(.12,.18,.30, .34*vFade*d*d); }`,
      transparent: true,
      depthWrite: false,
    }),
  );
  const object = new THREE.Group();
  const air = swarm(kit, flakes, n, 5);
  air.renderOrder = 6;
  object.add(air);
  if (!kit.light) {
    const down = swarm(kit, shadows, Math.round(n * 0.6), 5);
    down.renderOrder = 3;
    object.add(down);
  }
  return {
    object,
    place(l) {
      uBox.value.set(l.clear.x + 6, 10.5, l.clear.z + 4.5);
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}

interface Flight {
  mesh: THREE.InstancedMesh;
  from: THREE.Vector3;
  /** Where it comes down: in the plan, and on the ground. */
  spot: Spot;
  to: THREE.Vector3;
  start: number;
  seconds: number;
  swing: number;
  beat: number;
  spin: number;
  heading: number;
}

/**
 * Every so often one leaf comes down, rocking and turning, and stays where it lands: in the
 * strip behind the board or beside it, never on it.
 */
export function fallingLeaves(kit: Kit, shapes: THREE.BufferGeometry[], material: THREE.Material): Part {
  const object = new THREE.Group();
  if (kit.still || kit.light) return { object };
  const r = new Rand(907);
  let layout: Layout | null = null;
  let now = 0;
  let next = 3.5;
  let turn = 0;
  const flights = Array.from({ length: 6 }, (_, i): Flight => {
    const g = kit.keep(shapes[i % shapes.length].clone());
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array([r.next(), r.range(0.15, 0.6), 0, r.next()]), 4));
    const mesh = kit.keep(new THREE.InstancedMesh(g, material, 1));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER.solid;
    mesh.visible = false;
    object.add(mesh);
    return { mesh, from: new THREE.Vector3(), spot: { x: 0, z: 0 }, to: new THREE.Vector3(), start: 0, seconds: 1, swing: 0, beat: 0, spin: 0, heading: 0 };
  });

  const launch = (f: Flight, l: Layout) => {
    for (let tries = 0; tries < 60; tries++) {
      const behind = r.next() < 0.72;
      f.spot = behind
        ? { x: r.range(-1, 1) * (l.clear.x + 0.8), z: -l.clear.z - r.range(0.35, 1.9) }
        : { x: r.sign() * (l.clear.x + r.range(0.4, 1.4)), z: r.range(-1, 0.8) * l.clear.z };
      if (l.free(f.spot.x, f.spot.z, 0.28)) break;
    }
    const at = l.at(f.spot.x, f.spot.z);
    const height = r.range(6.5, 8);
    f.to.set(at.x, 0, at.z);
    f.from.copy(f.to).add(new THREE.Vector3(-r.range(2.5, 5), height, -r.range(0.4, 2)));
    f.seconds = height / r.range(1.55, 1.95);
    f.start = now;
    f.swing = r.range(0.35, 0.6);
    f.beat = r.range(2.6, 3.6);
    f.spin = r.sign() * r.range(1.1, 2.4);
    f.heading = r.next() * 6.28;
    f.mesh.visible = true;
  };

  const q = new THREE.Quaternion();
  const tip = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const m = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  /** Shows it `t` seconds into its fall. */
  const show = (f: Flight, t: number) => {
    // it settles over the last third of a second
    const air = THREE.MathUtils.smoothstep(f.seconds - t, 0, 0.45);
    const phase = f.beat * t;
    const heading = f.heading + f.spin * t * (0.35 + 0.65 * air);
    axis.set(Math.cos(f.heading), 0, Math.sin(f.heading));
    p.lerpVectors(f.from, f.to, Math.min(1, t / f.seconds)).addScaledVector(axis, Math.sin(phase) * f.swing * air);
    p.y += 0.1 * Math.cos(phase * 2) * air + 0.12 * air;
    q.setFromAxisAngle(UP, heading);
    axis.set(-Math.sin(f.heading), 0, Math.cos(f.heading));
    q.premultiply(tip.setFromAxisAngle(axis, Math.cos(phase) * 0.85 * air));
    f.mesh.setMatrixAt(0, m.compose(p, q, one));
    // From high up its shadow would sweep across the whole board, often without the leaf in sight: it has one only just before it lands.
    f.mesh.castShadow = air < 0.5;
    f.mesh.instanceMatrix.needsUpdate = true;
  };
  const down = (f: Flight) => now >= f.start + f.seconds;
  return {
    object,
    place(l) {
      layout = l;
      for (const f of flights) {
        if (!f.mesh.visible) continue;
        const at = l.at(f.spot.x, f.spot.z);
        f.mesh.visible = l.free(f.spot.x, f.spot.z, 0.1) && l.blank(at.x, at.z, 0.2);
        f.to.set(at.x, 0, at.z);
        if (down(f)) show(f, f.seconds);
      }
    },
    update(_dt, time) {
      const was = now;
      now = time;
      if (time > next && layout) {
        launch(flights[turn++ % flights.length], layout);
        next = time + r.range(9, 20);
      }
      for (const f of flights) if (f.mesh.visible && was < f.start + f.seconds) show(f, Math.min(now - f.start, f.seconds));
    },
  };
}

/** What rises `from` a point of a cup of tea that has been standing for a while: seen only when one looks for it. */
export function steam(kit: Kit, cup: THREE.Object3D, from: THREE.Vector3): Part {
  const uTime = { value: 11 };
  const m = kit.surface(
    {
      name: 'steam',
      uniforms: { uTime, uFrom: { value: from } },
      vertexPars: /* glsl */ `uniform vec3 uFrom;`,
      vertex: /* glsl */ `
        // stands upright and turns to the eye
        vec3 foot = (modelMatrix*vec4(uFrom, 1.)).xyz;
        vec2 away = normalize(cameraPosition.xz-foot.xz);
        vQ = vec3(position.x, position.y*.5+.5, 0.);
        transformed = uFrom + transpose(mat3(modelMatrix))*vec3(away.y*position.x*.75, vQ.y*2.4, -away.x*position.x*.75);`,
      fragment: /* glsl */ `
        uniform float uTime;
        // a sheet of vapour that folds over on itself as it climbs
        float sheet(vec2 p, float seed){
          float up = p.y - uTime*.16;
          vec2 q = p;
          q.x += (noise(vec3(up*2.4, seed, uTime*.07))-.5)*1.15*p.y;
          q.x += (noise(vec3(q.x*2.+seed, up*4.6, uTime*.11+3.))-.5)*.62*smoothstep(0., .5, p.y);
          float wide = .055+.30*pow(p.y, .8), x = q.x/wide;
          float fold = noise(vec3(q.x*5.5+seed*3., up*3.1, uTime*.13));
          // brightest where the sheet is seen edge on
          return exp(-x*x*1.3)*(.22+.9*pow(1.-abs(fold*2.-1.), 5.));
        }
        void surf(inout Surf s){
          vec2 p = vQ.xy;
          float d = sheet(p-vec2(-.08,0.), 1.7) + .7*sheet(p-vec2(.12,0.), 6.1);
          d *= smoothstep(0.,.14,p.y)*pow(1.-p.y, 1.5)*smoothstep(1.,.6,abs(p.x));
          s.colour = vec3(.95,.97,1.); s.rough = 1.;
          s.alpha = .30*d;
        }`,
    },
    { transparent: true, depthWrite: false, side: THREE.DoubleSide },
  );
  const quad = kit.keep(new THREE.PlaneGeometry(2, 2));
  quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const mesh = new THREE.Mesh(quad, m);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return {
    object: mesh,
    place() {
      mesh.position.copy(cup.position);
      mesh.rotation.copy(cup.rotation);
      mesh.scale.copy(cup.scale);
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}
