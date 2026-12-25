/**
 * For `stiff` of kinds that are thin or hollow: wherever a buried piece lies deeper than the ground, earth covers it, `more`
 * of it where that is said. Else one would look at the ground beneath a piece, which is black, for nobody is meant to see it.
 * This is worked out just before the earth is laid on, and is the one place where a kind can move its own corners.
 */
export const covered = (more = '0.') => `(p.y += max(0., uDust*(max(.016, .03 + .14*v) + ${more}) - (LYING*vec4(p, 1.)).y), 0.)`;
