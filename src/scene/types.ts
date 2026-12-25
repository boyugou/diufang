import type * as THREE from 'three';
import type { Side } from '../engine/engine';

// World units: 1 is the gap between two lines. The board is centred on the origin,
// columns run along +x, rows along +z, y is up and the ground is y = 0.

export type SceneId = 'loess' | 'wheat' | 'slate' | 'brick' | 'shore' | 'rain' | 'snow' | 'kang' | 'lamp' | 'lantern';
export type PieceId = 'stone' | 'pit' | 'reed' | 'corn' | 'date' | 'cap' | 'coin' | 'yunzi' | 'jade';
/** All that can lie there. Pebbles against broken pottery are seen only in the history of the game. */
export type PiecesId = PieceId | 'shard';
export type Quality = 'low' | 'mid' | 'high';

/** What the lines on the ground look like. */
export interface BoardSpec {
  cols: number;
  rows: number;
  palace: boolean;
  corners: boolean;
}

/**
 * A playing piece. Its origin is where it touches the ground, under its centre of mass,
 * so at position.y = 0 it rests naturally. It fits inside a circle of radius 0.40.
 */
export type Piece = THREE.Mesh & {
  userData: {
    side: Side;
    seed: number;
    radius: number;
    height: number;
    /** 0 clean … 1 caked in earth, for stones that are dead but still on the board */
    dust(k: number, colour: THREE.Color): void;
  };
};

export interface PieceSet {
  readonly id: PiecesId;
  /** `seed` picks shape, tint and markings. The same seed always gives the same piece. */
  make(side: Side, seed: number): Piece;
  /** Frees what belongs to this piece alone. */
  drop(piece: Piece): void;
  /** for a board with so many pieces that each cannot be drawn by itself */
  readonly crowd: Crowd;
  dispose(): void;
}

/**
 * Pieces that are drawn together, with one call for all that have the same shape. Not they belong in the scene, but `group`,
 * which shows each of them wherever it is.
 */
export interface Crowd {
  readonly group: THREE.Object3D;
  make(side: Side, seed: number): Piece;
  /** Without a piece, all of them go. */
  drop(piece?: Piece): void;
}

/** What the rest of the stage needs to know about the scene it is in. */
export interface Look {
  /** colour and amount (0…1) of what flies up when something lands */
  dust: THREE.Color;
  dustAmount: number;
  /** marks drawn on the ground: scratched dark into earth, or chalked light on stone */
  mark: THREE.Color;
  markLight: boolean;
  /** true at night, when the interface should step back a little */
  dark: boolean;
  /** where the lamp hangs in the scene that has one; it moves when the props are laid out again */
  lamp?: THREE.Vector3;
}

/** The part of the ground that must stay clear of props: board, both piles and their labels. */
export interface Clear {
  x: number;
  z: number;
}
