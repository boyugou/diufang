import { CALLED, recorded } from '../src/content/tradition';
import { tr } from '../src/i18n';
import { pebble } from './board';
import { halves, wide } from './parts';

/**
 * Shaanxi as a board: a stone for every county and district, on a grid with a hundred li from one line to the next. So
 * is the Yu ji tu, the map of 1136 on a stele in the Forest of Steles in Xi’an, and like that one it has rivers and no
 * borders.
 */
const [WIDE, HIGH] = [11, 18];

type Point = [x: number, y: number];
/** Degrees east and north as boxes from the corner in the northwest. A degree of longitude is as wide as in the middle of the province. */
const at = (east: number, north: number): Point => [((east - 105.36) * 90.6) / 50, ((39.65 - north) * 111) / 50];
const numbers = (text: string) => text.split(' ').map(Number);

/** The seats of counties and districts, land by land as in CALLED, under the names they had when their gazetteers were written. */
const SEATS = [
  '新城 108.96 34.27, 碑林 108.93 34.23, 莲湖 108.94 34.27, 灞桥 109.06 34.27, 未央 108.94 34.29, 雁塔 108.94 34.22, 阎良 109.22 34.66, 临潼 109.21 34.37, 长安 108.94 34.16, 蓝田 109.31 34.16, 周至 108.21 34.16, 户县 108.61 34.11, 高陵 109.09 34.54, 渭滨 107.15 34.35, 金台 107.14 34.38, 宝鸡县 107.38 34.35, 凤翔 107.39 34.52, 岐山 107.62 34.44, 扶风 107.87 34.36, 眉县 107.74 34.27, 陇县 106.85 34.89, 千阳 107.13 34.64, 麟游 107.79 34.68, 凤县 106.52 33.91, 太白 107.31 34.06, 秦都 108.71 34.33, 渭城 108.73 34.36, 杨陵 108.07 34.27, 兴平 108.49 34.30, 三原 108.94 34.62, 泾阳 108.84 34.53, 乾县 108.24 34.53, 礼泉 108.43 34.48, 永寿 108.14 34.69, 彬县 108.08 35.04, 长武 107.79 35.21, 旬邑 108.33 35.11, 淳化 108.58 34.80, 武功 108.21 34.26, 渭南 109.49 34.50, 华县 109.77 34.51, 潼关 110.24 34.54, 大荔 109.94 34.80, 合阳 110.14 35.24, 澄城 109.93 35.18, 蒲城 109.59 34.96, 白水 109.59 35.18, 韩城 110.44 35.48, 华阴 110.09 34.57, 富平 109.18 34.75, 耀县 108.97 34.91, 宜君 109.11 35.39, 铜川 109.07 35.07',
  '榆林 109.75 38.29, 神木 110.50 38.84, 府谷 111.06 39.03, 横山 109.29 37.96, 靖边 108.80 37.59, 定边 107.60 37.59, 绥德 110.26 37.51, 米脂 110.17 37.76, 佳县 110.49 38.02, 吴堡 110.73 37.45, 清涧 110.12 37.09, 子洲 110.03 37.61, 延安 109.49 36.59, 延长 110.01 36.58, 延川 110.19 36.88, 子长 109.68 37.14, 安塞 109.32 36.86, 志丹 108.76 36.82, 吴旗 108.17 36.92, 甘泉 109.35 36.28, 富县 109.37 35.99, 洛川 109.43 35.76, 宜川 110.17 36.05, 黄龙 109.83 35.58, 黄陵 109.26 35.58',
  '商州 109.93 33.87, 洛南 110.14 34.09, 丹凤 110.32 33.70, 商南 110.88 33.53, 山阳 109.88 33.53, 镇安 109.15 33.42, 柞水 109.11 33.68, 安康 109.02 32.69, 汉阴 108.50 32.89, 石泉 108.25 33.04, 宁陕 108.31 33.31, 紫阳 108.53 32.52, 岚皋 108.90 32.31, 平利 109.35 32.39, 镇坪 109.52 31.89, 旬阳 109.37 32.83, 白河 110.11 32.81, 汉中 107.03 33.07, 南郑 106.94 33.01, 城固 107.33 33.15, 洋县 107.55 33.22, 西乡 107.76 32.99, 勉县 106.67 33.16, 宁强 106.25 32.83, 略阳 106.15 33.33, 镇巴 107.89 32.54, 留坝 106.92 33.62, 佛坪 107.98 33.52',
];
/** Cities that stand in the lists as one, and here with the districts and the county whose books have the game. */
const CITIES: Record<string, string[]> = { 宝鸡: ['渭滨', '金台', '宝鸡县'], 咸阳: ['秦都', '渭城'] };

/** The places of one land of CALLED, by its number there. */
const placesOf = (land: number) => [...new Set(CALLED.lands[land].names.flatMap(({ where }) => where.zh.split('、')))];
export interface Stone {
  place: string;
  land: number;
  x: number;
  y: number;
  /** whether the game is on record there */
  known: boolean;
}
export const STONES: Stone[] = apart(
  SEATS.flatMap((seats, land) => {
    const known = placesOf(land).flatMap((place) => CITIES[place] ?? place);
    return seats.split(', ').map((seat) => {
      const [place, ...where] = seat.split(' ');
      const [x, y] = at(...(where.map(Number) as Point));
      return { place, land, x, y, known: known.includes(place) };
    });
  }),
  0.38,
);

/** Stones that would lie on each other move aside, as little as they can. */
function apart(stones: Stone[], room: number) {
  for (let round = 0; round < 80; round++)
    stones.forEach((a, i) =>
      stones.slice(i + 1).forEach((b) => {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const far = Math.hypot(dx, dy);
        const by = far < room ? (room - far) / far / 2 : 0;
        a.x -= dx * by;
        a.y -= dy * by;
        b.x += dx * by;
        b.y += dy * by;
      }),
    );
  return stones;
}

/** What the game is called, beside the stone where it is called so. The plain has too many for that. */
export const NAMED: [name: string, place: string, x: number, y: number][] = [
  ['顶方', '府谷', -0.78, 0],
  ['下方', '神木', -0.78, 0],
  ['下方', '榆林', -0.78, 0],
  ['下方', '靖边', -0.78, 0],
  ['下方', '子洲', -0.78, 0],
  ['放六', '清涧', 1.25, 0],
  ['丢方', '延安', -0.78, 0],
  ['搁方', '宜川', -0.78, 0],
  ['接方', '黄陵', -0.78, 0],
  ['栽方', '洛南', 0.78, 0],
  ['成方', '山阳', 0.78, 0.06],
  ['行方', '柞水', -0.78, 0],
  ['丢方', '镇安', 0.72, 0.16],
  ['掐方', '旬阳', 0.55, -0.36],
  ['丢方', '安康', 0.8, 0.22],
  ['压方', '城固', -0.14, -0.56],
  ['扎方', '汉中', -0.05, 0.76],
];

/** Rivers from their springs down: how wide, and through which places. */
const RIVERS: [width: number, course: string][] = [
  // the Yellow River
  [0.12, '111.42 39.62, 111.14 39.38, 111.08 39.02, 110.88 38.75, 110.65 38.45, 110.52 38.01, 110.76 37.44, 110.70 37.20, 110.42 37.05, 110.43 36.86, 110.42 36.72, 110.50 36.45, 110.44 36.15, 110.50 35.90, 110.60 35.67, 110.56 35.45, 110.33 35.15, 110.27 34.90, 110.27 34.64, 110.70 34.60, 111.42 34.82'],
  // the Wei
  [0.075, '105.36 34.62, 105.90 34.52, 106.55 34.47, 107.14 34.36, 107.38 34.33, 107.75 34.28, 108.08 34.23, 108.50 34.22, 108.71 34.32, 108.95 34.40, 109.25 34.46, 109.50 34.55, 109.95 34.66, 110.27 34.64'],
  // the Han
  [0.075, '106.20 32.95, 106.68 33.13, 107.03 33.05, 107.33 33.12, 107.55 33.20, 107.90 33.10, 108.25 33.03, 108.40 32.75, 108.53 32.53, 108.80 32.60, 109.02 32.70, 109.37 32.82, 110.11 32.83, 110.60 32.83, 111.42 32.55'],
];
/** The Qinling Mountains, between the plain and the south. */
const RIDGE: Point[] = [[2.9, 12.98], [4.0, 12.95], [4.85, 12.92], [5.7, 12.88], [6.55, 12.84], [7.4, 12.8]];
/** A line through all of them without a corner. */
function course(points: Point[]) {
  const f = (v: number) => +v.toFixed(2);
  const [first, ...rest] = points;
  return rest.reduce((d, [x, y], i) => {
    const [before, from, after] = [points[Math.max(0, i - 1)], points[i], points[Math.min(points.length - 1, i + 2)]];
    return `${d}C${f(from[0] + (x - before[0]) / 6)} ${f(from[1] + (y - before[1]) / 6)} ${f(x - (after[0] - from[0]) / 6)} ${f(y - (after[1] - from[1]) / 6)} ${f(x)} ${f(y)}`;
  }, `M${f(first[0])} ${f(first[1])}`);
}

/** One box of the drawing. Letters have to be of a common size in it, for some browsers never draw them smaller than 12 pixels. */
const BOX = 40;
const PEBBLES = Array.from({ length: 8 }, (_, i) => pebble(0, 0, i * 7, 0.165));
const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);

/** The name of a land, in two lines if one has no room for it: that of `.shaanxi b` is six em wide. */
function Land({ at: i, children: name }: { at: number; children: string }) {
  const even = wide(name) > 6 && halves(name);
  return (
    <b class={`d land-${i}`}>
      {even ? (
        <>
          {even[0]}
          <br />
          {even[1]}
        </>
      ) : (
        name
      )}
    </b>
  );
}

/** The lists beside it say all of this in words. */
export const Shaanxi = () => (
  <div class="shaanxi" aria-hidden="true">
    <svg viewBox={`-10 -10 ${WIDE * BOX + 20} ${HIGH * BOX + 20}`}>
      <defs>
        {PEBBLES.map((d, i) => (
          <path id={`pebble-${i}`} d={d} />
        ))}
      </defs>
      <g transform={`scale(${BOX})`}>
        <path class="ruled" d={range(WIDE).map((x) => `M${x} 0V${HIGH}`).join('') + range(HIGH).map((y) => `M0 ${y}H${WIDE}`).join('')} />
        {RIVERS.map(([width, points]) => (
          <path class="river" stroke-width={width} d={course(points.split(', ').map((p) => at(...(numbers(p) as Point))))} />
        ))}
        <path class="ridge" d={RIDGE.map(([x, y]) => `M${(x - 0.43).toFixed(2)} ${y}l.17-.17 .09 .09 .18-.27 .19 .25 .08-.08 .15 .18`).join('')} />
        {STONES.map(({ x, y, known }, i) => (
          <use class={known ? undefined : 'open'} href={`#pebble-${i % PEBBLES.length}`} x={x.toFixed(2)} y={y.toFixed(2)} />
        ))}
      </g>
      {NAMED.map(([name, place, dx, dy]) => {
        const stone = STONES.find((s) => s.place === place)!;
        const [written, tag] = recorded(name);
        return (
          <text class="d" lang={tag} x={Math.round((stone.x + dx) * BOX)} y={Math.round((stone.y + dy + 0.17) * BOX)}>
            {written}
          </text>
        );
      })}
    </svg>
    {CALLED.lands.slice(0, 3).map(({ land }, i) => (
      <Land at={i}>{tr(land)}</Land>
    ))}
  </div>
);
