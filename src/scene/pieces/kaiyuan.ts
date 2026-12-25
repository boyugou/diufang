/**
 * 開元通寳, as it stands on the coins of the Tang in the clear hand of Ouyang Xun: 開 above the hole, 元 below it, 通 to its
 * right and 寳 to its left. Drawn stroke by stroke, each character in a box of 100 by 100 with y downwards.
 */
interface Character {
  /** Lines through these points: x, y, x, y … */
  strokes: readonly (readonly number[])[];
  /** Where the box lies on a coin with a radius of 0.35: left, top, right, bottom. */
  box: readonly [number, number, number, number];
}

const KAI: Character = {
  box: [-0.105, -0.274, 0.105, -0.127],
  strokes: [
    // the two leaves of the gate
    [8, 4, 6, 98],
    [8, 5, 40, 5],
    [8, 22, 40, 22],
    [8, 39, 40, 39],
    [40, 5, 40, 39],
    [92, 4, 94, 98],
    [60, 5, 92, 5],
    [60, 22, 92, 22],
    [60, 39, 92, 39],
    [60, 5, 60, 39],
    // and what stands in it
    [27, 57, 73, 57],
    [22, 76, 78, 76],
    [41, 57, 39, 78, 29, 98],
    [60, 57, 60, 98],
  ],
};

const YUAN: Character = {
  box: [-0.106, 0.13, 0.106, 0.272],
  strokes: [
    [31, 8, 69, 8],
    // its long stroke is lifted at the left end, by which people know the coin
    [1, 25, 6, 34, 14, 39, 97, 39],
    [38, 39, 37, 56, 31, 72, 20, 85, 4, 95],
    [61, 39, 61, 76, 63, 86, 70, 91, 86, 91, 93, 86, 96, 73],
  ],
};

const TONG: Character = {
  box: [0.128, -0.108, 0.28, 0.108],
  strokes: [
    // three dots and the long stroke they are carried by
    [5, 9, 17, 17],
    [3, 31, 15, 39],
    [3, 53, 15, 59],
    [13, 65, 9, 84],
    [2, 94, 10, 86, 18, 86, 36, 93, 60, 95.5, 95, 93],
    [36, 7, 88, 7, 66, 21],
    [52, 14, 70, 24],
    [36, 80, 36, 29, 91, 29, 91, 80],
    [36, 46, 91, 46],
    [36, 63, 91, 63],
    [64, 29, 64, 80],
  ],
};

const BAO: Character = {
  box: [-0.281, -0.112, -0.127, 0.112],
  strokes: [
    // a roof
    [50, 0, 50, 9],
    [4, 21, 7, 10, 93, 10, 95, 21],
    // jade under it
    [12, 21, 46, 21],
    [15, 33, 43, 33],
    [10, 45, 48, 45],
    [29, 21, 29, 45],
    [64, 18, 56, 28],
    [59, 25, 91, 25, 87, 32],
    [74, 25, 74, 46],
    [65, 32, 58, 43],
    [83, 32, 91, 42],
    // and a cowrie, whose two marks touch neither side
    [24, 89, 24, 54, 76, 54, 76, 89],
    [35, 65.5, 65, 65.5],
    [35, 77, 65, 77],
    [24, 89, 76, 89],
    [37, 90, 20, 100],
    [63, 90, 80, 100],
  ],
};

const num = (x: number) => x.toFixed(4);

/** The lines of a character, one call each. */
function lines({ strokes, box: [left, top, right, bottom] }: Character) {
  const calls: string[] = [];
  for (const points of strokes)
    for (let i = 0; i + 3 < points.length; i += 2) {
      const at = (k: number) => [left + ((right - left) * points[k]) / 100, top + ((bottom - top) * points[k + 1]) / 100];
      const [[x, y], [u, v]] = [at(i), at(i + 2)];
      const [dx, dy] = [u - x, v - y];
      calls.push(`line(q, vec2(${num(x)}, ${num(y)}), vec2(${num(dx)}, ${num(dy)}), ${(1 / (dx * dx + dy * dy)).toFixed(2)});`);
    }
  return calls.join(' ');
}

/** The same, for those near it: whoever is further away than its shadow reaches need not ask every line. */
const near = ({ strokes, box }: Character) => {
  const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  return `if (max(abs(q.x - ${num(x)}) - ${num((box[2] - box[0]) / 2)}, abs(q.y - ${num(y)}) - ${num((box[3] - box[1]) / 2)}) < .034) { ${lines({ strokes, box })} }`;
};

/** `written(q)` is the way from the nearest line of the inscription to `q`, and the square of its length. */
export const INSCRIPTION = /* glsl */ `
vec3 closest;
void line(vec2 q, vec2 from, vec2 way, float k){
  vec2 off = q - from;
  off -= way*clamp(dot(off, way)*k, 0., 1.);
  float far = dot(off, off);
  if (far < closest.z) closest = vec3(off, far);
}
vec3 written(vec2 q){
  closest = vec3(1., 0., 1.);
  if (abs(q.x) < abs(q.y)) {
    if (q.y < 0.) { ${near(KAI)} }
    else { ${near(YUAN)} }
  }
  else if (q.x > 0.) { ${near(TONG)} }
  else { ${near(BAO)} }
  return closest;
}
`;
