// The stage on its own. Hash: #scene=loess&pieces=stone&view=game&n=30&act=place|move|form|take|bury&marks=1
import { sets } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import { Stage, type BoardState } from '../src/scene/stage';
import type { PieceId, SceneId } from '../src/scene/types';

const h = new URLSearchParams(location.hash.slice(1));
const get = (k: string, d: string) => h.get(k) ?? d;
const [scene, pieces] = [get('scene', 'loess') as SceneId, get('pieces', 'stone') as PieceId];
await Promise.all([places.bring(scene), sets.bring(pieces)]);
const stage = new Stage(document.getElementById('app')!, {
  quality: 'high',
  sharp: 'full',
  rate: 60,
  still: h.has('still'),
  scene,
  pieces,
});
const cols = +get('cols', '7');
const rows = +get('rows', '7');
void stage.setBoard({ cols, rows, palace: h.has('palace'), corners: true }, +get('draw', '0'));
const n = +get('n', '30');
const cells = new Array(cols * rows).fill(0);
let s = 7;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < n; i++) {
  let p = 0;
  do p = Math.floor(rnd() * cells.length);
  while (cells[p]);
  cells[p] = (i % 2) + 1;
}
const total = [Math.ceil(cells.length / 2), Math.floor(cells.length / 2)];
const lost = [+get('lost0', '0'), +get('lost1', '0')] as [number, number];
const on = [1, 2].map((k) => cells.filter((c) => c === k).length);
const state: BoardState = { cells, hand: [total[0] - on[0] - lost[0], total[1] - on[1] - lost[1]], lost };
stage.arrange(state);
stage.setView(get('view', 'game') as 'home' | 'game', { top: 70, right: 24, bottom: 150, left: 24 }, 0);
Object.assign(window, { stage, state });
