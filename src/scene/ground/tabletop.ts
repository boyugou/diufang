import type * as THREE from 'three';
import type { Clear, Quality } from '../types';
import type { View } from './view';

/** A table with the board on it. */
export interface TableTop {
  readonly group: THREE.Group;
  /** Cuts it to size. Says yes if a picture of its top has to be taken again. */
  fit(c: Clear): boolean | void;
  /** Starts building the programs that paint what lies around it. */
  compile?(): void;
  /** Paints what lies around it, if that has changed. Says whether it had. */
  paint?(): boolean;
  dispose(): void;
}

/** The table of one place. */
export interface TableOf {
  /** Anything further than this from the middle of the board would hang in the air. */
  half(c: Clear): { x: number; z: number };
  /**
   * `lit` is the light that falls on the ground below. Where the ground is only a picture, `picture` makes the one of its
   * top, with the material of the ground or with another, and else it gives nothing.
   */
  make(o: { renderer: THREE.WebGLRenderer; view: View; quality: Quality; lit: THREE.Color }, picture: (m?: THREE.MeshStandardMaterial) => THREE.Material | undefined): TableTop;
}
