import type { Side } from '../engine/engine';
import type { PieceId, SceneId } from '../scene/types';

const files = import.meta.glob<string>('../assets/pieces/*.webp', { eager: true, query: '?url', import: 'default' });
const places = import.meta.glob<string>('../assets/places/*.webp', { eager: true, query: '?url', import: 'default' });

/** A picture of a piece, made by scripts/portraits.mjs. */
export const portrait = (id: PieceId, side: Side) => files[`../assets/pieces/${id}${side}.webp`];
/** A photograph of a place, made by scripts/places.mjs. */
export const photograph = (id: SceneId) => places[`../assets/places/${id}.webp`];
