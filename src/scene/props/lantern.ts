import * as THREE from 'three';
import { sway } from '../env/lanterns';
import { shadeUniforms } from '../shade';
import { Candle } from './candle';
import { crackers, STRING } from './crackers';
import { heap, TIP } from './heap';
import type { Kit, Part } from './kit';
import type { Layout, Spot } from './layout';
import { rabbit, RABBIT } from './rabbit';
import { RED, redLantern } from './redlantern';
import { outline } from './sight';
import { treats } from './treats';

const STILL = new THREE.Vector2();
/**
 * On a phone held upright there is a hand's breadth between the board and the bar above it during a game: room for what is
 * low, but whatever is tall goes this far back.
 */
const AWAY = 3.4;

/** A lantern on a stick that a child has stuck into the snow. It sways in the same wind as those that light the yard. */
function onStick(kit: Kit): Part {
  const candle = new Candle(0, '#ff8446', 5, 0.55);
  const object = new THREE.Group();
  const ball = redLantern(kit, candle);
  ball.position.copy(TIP);
  ball.rotation.order = 'XZY';
  object.add(heap(kit), ball);
  let size = 1;
  const wind = new THREE.Vector2();
  const v = new THREE.Vector3();
  /** Lets it hang the way the wind has it, or straight down, and has its light and its shadow follow. */
  const hang = (time: number | null) => {
    const turn = Math.atan2(-object.matrix.elements[2], object.matrix.elements[0]);
    if (time === null) wind.set(0, 0);
    else sway(1, time, wind).rotateAround(STILL, turn);
    ball.rotation.set(-wind.y * 0.07, time === null ? 0 : 0.5 * Math.sin(time * 0.37) + 0.25 * Math.sin(time * 0.83), wind.x * 0.07);
    ball.updateMatrix();
    const at = (y: THREE.Vector3) => y.applyMatrix4(ball.matrix).applyMatrix4(object.matrix);
    candle.put(at(v.copy(RED.flame)), size);
    at(v.set(0, RED.middle, 0));
    shadeUniforms.shBall.value.set(v.x, v.y, v.z, RED.wide * size);
  };
  return {
    object,
    place(l) {
      const [x, z, turn] = l.tall ? [3.25, -l.clear.z - (l.words ? 0.85 : AWAY), -0.25] : [-4.6, -l.clear.z - 2.2, -0.42];
      // what counts is whether the lantern itself is seen
      ball.castShadow = true;
      const at = l.stand(object, x, z, turn, 0.9);
      ball.castShadow = false;
      size = at.size;
      l.touch(at, 1.15, 1, turn, 0.5, 0.5);
      object.updateMatrix();
      hang(null);
    },
    update(_, time) {
      hang(time);
      candle.burn(time);
    },
  };
}

/** The paper rabbit that somebody has just left standing there. */
function toy(kit: Kit): Part {
  const candle = new Candle(1, '#ffa862', 2.4, 0.85);
  const object = rabbit(kit, candle);
  const v = new THREE.Vector3();
  let size = 1;
  const shine = () => candle.put(v.copy(RABBIT.flame).applyMatrix4(object.matrix), size);
  return {
    object,
    place(l) {
      const [x, z, turn] = l.tall ? [0.05, -l.clear.z - (l.words ? 1.15 : AWAY), -2.3] : [5.3, -l.clear.z - 1.25, -2.65];
      const at = l.stand(object, x, z, turn, 1.3);
      size = at.size;
      l.touch(at, 1.3, 0.62, turn, 0.62, 0.55);
      object.updateMatrix();
      shine();
    },
    update(_, time) {
      shine();
      candle.burn(time);
    },
  };
}

/** Half a tangerine under the bar of a phone looks like a mistake: what lies near the board shows there almost whole, or goes. */
function whole(o: THREE.Object3D) {
  let points: THREE.Vector3[] | undefined;
  const m = new THREE.Matrix4();
  return ({ tall, sight }: Layout, turn = 0) => ({
    snap(s: Spot): Spot {
      if (!tall || !sight) return s;
      m.makeRotationY(turn).setPosition(s.x, 0, s.z);
      const seen = (points ??= outline(o)).map((p) => p.clone().applyMatrix4(m));
      // The upper bar of a tablet does not span the window, but it covers all that is to the left above the board.
      const under = sight.eye.aspect > 0.6 && s.x < 0;
      return !under && sight.share(seen, false) > 0.7 ? s : { x: s.x, z: s.z - AWAY };
    },
  });
}

/** The dish goes the same way as what is tall when there is no room for it. The cup and its tangerines are nearer to the board. */
function eaten(kit: Kit): Part[] {
  const { dish, cup, shells } = treats(kit);
  const part = ({ object, feet }: typeof dish, r: number, spot: (l: Layout) => number[]): Part => {
    const fit = whole(object);
    return {
      object,
      place(l) {
        const [x, back] = spot(l);
        const z = -l.clear.z - back;
        const at = l.stand(object, x, z, 0, r, fit(l));
        for (const [dx, dz, half, dark] of feet) {
          l.touch({ ...at, x: at.x + dx, z: at.z + dz }, half * 1.35, half * 1.3, 0, dark, 0.4);
          l.take(x + dx, z + dz, half);
        }
      },
    };
  };
  const near = (l: Layout) => [l.tall ? (l.words ? -3.7 : -2.1) : 2.25, 0.38];
  return [part(dish, 1.1, (l) => (l.tall ? [-5, l.words ? 1.05 : AWAY] : [0.1, 1.05])), part(shells, 0.5, near), part(cup, 0.5, near)];
}

function unlit(kit: Kit): Part {
  const object = crackers(kit);
  const fit = whole(object);
  return {
    object,
    place(l) {
      const [x, z, turn] = l.tall ? [1.95, -l.clear.z - (l.words ? 0.12 : 0.3), -0.1] : [-4.2, -l.clear.z - 0.55, 0.08];
      const at = l.stand(object, x, z, turn, 0.5, fit(l, turn));
      for (const k of [-0.7, 0, 0.7]) l.take(x + k * STRING.long * Math.cos(turn), z - k * STRING.long * Math.sin(turn), STRING.wide);
      l.touch(at, STRING.long, STRING.wide, turn, 0.4, 0.2);
    },
  };
}

/** A farmyard on an evening of the New Year. The children have run off to look at something. */
export function lantern(kit: Kit): Part[] {
  return [onStick(kit), toy(kit), ...eaten(kit), unlit(kit)];
}
