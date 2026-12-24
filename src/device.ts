/**
 * Whether this is a phone or a tablet, held in the hand and used with a finger. Either question
 * alone misses some: where the screen also takes a pen, the finger counts as a fine pointer.
 */
export const handheld = () => matchMedia('(pointer: coarse), (hover: none)').matches;
