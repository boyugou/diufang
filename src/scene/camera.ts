import * as THREE from 'three';

export interface Pose {
  target: THREE.Vector3;
  distance: number;
  /** radians; 0 looks from +z towards the far side */
  azimuth: number;
  /** radians above the ground */
  elevation: number;
  fov: number;
}

/** Space the interface covers, in CSS pixels. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
  /** how far something reaches into the window from its upper left corner, and from the upper right one */
  corners?: [Reach, Reach];
}
export interface Reach {
  w: number;
  h: number;
}

const DEG = Math.PI / 180;
export const pose = (x: number, z: number, distance: number, azimuth: number, elevation: number, fov = 30): Pose => ({
  target: new THREE.Vector3(x, 0, z),
  distance,
  azimuth: azimuth * DEG,
  elevation: elevation * DEG,
  fov,
});

export function apply(cam: THREE.PerspectiveCamera, p: Pose, swayX = 0, swayY = 0) {
  const az = p.azimuth + swayX;
  const el = THREE.MathUtils.clamp(p.elevation + swayY, 0.1, 1.55);
  const c = Math.cos(el);
  cam.position.set(p.target.x + Math.sin(az) * c * p.distance, Math.sin(el) * p.distance, p.target.z + Math.cos(az) * c * p.distance);
  cam.up.set(0, 1, 0);
  cam.lookAt(p.target);
  if (cam.fov !== p.fov) {
    cam.fov = p.fov;
    cam.updateProjectionMatrix();
  }
  cam.updateMatrixWorld();
}

/**
 * Moves and backs away until every point sits inside the part of the screen the interface leaves free:
 * in the middle of it, or with `low` on its lower edge. It never goes nearer than `nearest`, nor farther
 * than `farthest`, even if some points then lie behind the interface.
 *
 * `sides` are the left and the right side of the board, each from its far end to the near one. They stay clear of what
 * lies in the upper corners of the window: the board moves aside, only as far as it has to.
 */
export function fit(
  points: THREE.Vector3[],
  from: Pose,
  width: number,
  height: number,
  safe: Insets,
  { low = false, nearest = 0, farthest = Infinity, sides = [] }: { low?: boolean; nearest?: number; farthest?: number; sides?: THREE.Vector3[][] } = {},
): Pose {
  const cam = new THREE.PerspectiveCamera(from.fov, width / height, 0.1, 500);
  const p: Pose = { ...from, target: from.target.clone() };
  const w = Math.max(120, width - safe.left - safe.right);
  const h = Math.max(120, height - safe.top - safe.bottom);
  const cx = safe.left + w / 2;
  const cy = safe.top + h / 2;
  const v = new THREE.Vector3();
  const seen = (q: THREE.Vector3) => {
    v.copy(q).project(cam);
    return { x: (v.x * 0.5 + 0.5) * width, y: (0.5 - v.y * 0.5) * height };
  };
  /** how far to the right of the middle the board is */
  let aside = 0;
  // Never all the way at once: what lies nearer than the target grows and moves faster than reckoned here.
  for (let i = 0; i < 60; i++) {
    apply(cam, p);
    // Where each side passes the corner next to it, and how much room there is between the two.
    const pass = sides.map((side, k) => {
      const [far, near] = side.map(seen);
      const { w, h } = safe.corners?.[k] ?? { w: 0, h: 0 };
      const x = far.x + ((near.x - far.x) * (h - far.y)) / (near.y - far.y);
      return { x, room: far.y >= h ? Infinity : k ? width - w - x : x - w };
    });
    const [l, r] = pass.length ? pass.map((s) => s.room) : [Infinity, Infinity];
    aside += 0.5 * (l + r < 0 ? (r - l) / 2 : Math.max(-l, Math.min(r, -aside)));
    const broad = pass.length ? pass[1].x - pass[0].x : 0;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of points) {
      const { x, y } = seen(q);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const tight = Math.max((x1 - x0) / Math.max(120, w - 2 * Math.abs(aside)), (y1 - y0) / h, broad / Math.max(1, broad + l + r));
    p.distance = Math.min(farthest, Math.max(nearest, p.distance * tight ** 0.45));
    const unit = (1.3 * p.distance * Math.tan((p.fov * DEG) / 2)) / height;
    const dx = ((x0 + x1) / 2 - cx - aside) * unit;
    const dy = ((low ? y1 - safe.top - h : (y0 + y1) / 2 - cy) * unit) / Math.sin(p.elevation);
    p.target.x += Math.cos(p.azimuth) * dx + Math.sin(p.azimuth) * dy;
    p.target.z += -Math.sin(p.azimuth) * dx + Math.cos(p.azimuth) * dy;
  }
  return p;
}

export function blend(a: Pose, b: Pose, k: number): Pose {
  const m = THREE.MathUtils.lerp;
  return {
    target: a.target.clone().lerp(b.target, k),
    // geometric, so the zoom feels even
    distance: Math.exp(m(Math.log(a.distance), Math.log(b.distance), k)),
    azimuth: m(a.azimuth, b.azimuth, k),
    elevation: m(a.elevation, b.elevation, k),
    fov: m(a.fov, b.fov, k),
  };
}
