import * as THREE from 'three';
import { between, type Rng } from './random';

const TAU = Math.PI * 2;

/** Any orientation, so that no two pieces are cut from the same block at the same angle. */
export const spin = (r: Rng) =>
  new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * TAU, r() * TAU, r() * TAU)));
export const drift = (r: Rng) => new THREE.Vector3(r(), r(), r());
export const axis = (r: Rng) => new THREE.Vector3(between(r, -1, 1), between(r, -1, 1), between(r, -1, 1)).normalize();
/** A colour, somewhat lighter or darker than given. */
export const tint = (r: Rng, hex: string, by = 0.1) => new THREE.Color(hex).multiplyScalar(between(r, 1 - by, 1 + by));
/** Takes turns through a list by the golden ratio, so that pieces made one after another differ. */
export const pick = <T>(seed: number, from: readonly T[]) => from[Math.floor(((Math.abs(seed) * 0.6180339) % 1) * from.length)];
