import * as THREE from 'three';
import { sway } from '../env/lanterns';
import { shadeUniforms } from '../shade';
import { Candle } from './candle';
import { crackers, STRING } from './crackers';
import { heap, TIP } from './heap';
import type { Kit, Part } from './kit';
import { rabbit, RABBIT } from './rabbit';
import { RED, redLantern } from './redlantern';
import { treats } from './treats';

const STILL = new THREE.Vector2();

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
      const [x, z, turn] = l.tall ? [2.2, -l.clear.z - 1.2, -0.25] : [-4.9, -l.clear.z - 2.2, -0.42];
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
      const [x, z, turn] = l.tall ? [0.4, -l.clear.z - 1.6, -2.3] : [5.3, -l.clear.z - 1.25, -2.65];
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

function dish(kit: Kit): Part {
  const { object, feet } = treats(kit);
  return {
    object,
    place(l) {
      const [x, z] = l.tall ? [-2.7, -l.clear.z - 1.15] : [0.2, -l.clear.z - 1.05];
      const at = l.stand(object, x, z, 0, 1.1);
      for (const [dx, dz, r, dark] of feet) {
        l.touch({ ...at, x: at.x + dx, z: at.z + dz }, r * 1.35, r * 1.3, 0, dark, 0.4);
        l.take(x + dx, z + dz, r);
      }
    },
  };
}

function unlit(kit: Kit): Part {
  const object = crackers(kit);
  return {
    object,
    place(l) {
      const [x, z, turn] = l.tall ? [0.6, -l.clear.z - 0.75, 0.06] : [-l.clear.x + 2.05, l.clear.z + 0.68, 0.1];
      const at = l.stand(object, x, z, turn, 0.5);
      for (const k of [-0.7, 0, 0.7]) l.take(x + k * STRING.long * Math.cos(turn), z - k * STRING.long * Math.sin(turn), STRING.wide);
      l.touch(at, STRING.long, STRING.wide, turn, 0.4, 0.2);
    },
  };
}

/** A farmyard on an evening of the New Year. The children have run off to look at something. */
export function lantern(kit: Kit): Part[] {
  return [onStick(kit), toy(kit), dish(kit), unlit(kit)];
}
