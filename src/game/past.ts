// What the page about the history shows on the ground: board, pieces and place as the record that is being read
// has them. Where it says nothing about one of them, that is the player's own.
import { presetById } from '../engine/rules';
import type { PiecesId, SceneId } from '../scene/types';
import { unpack } from './notation';
import { settings } from './store';
import { desk, goOnAlone, lay, leaveMatch, stage, table } from './world';

interface Sight {
  /** the game that lies there, by the code in its link; it goes on by itself */
  game?: string;
  /** only a board of so many lines each way, and nobody there */
  lines?: number;
  scene?: SceneId;
  pieces?: PiecesId;
}

/** By the names in src/content/tradition.ts. */
export const SIGHTS: Record<string, Sight> = {
  qianyang: { game: 'PCGDXtLb8aLSo3HRwM7aqlLX2rrYc9alIwcEhu8h70A6dvt3bf2bpAMlRdInm2' },
  // chalk on paving, sticks against pebbles
  xian: { game: 'PcgnueoPvvckToi0yM4kjWUV7So7ptnlZ4par3BzGBZArVhIg', scene: 'brick', pieces: 'stone' },
  // on the ground, four slanting lines in the middle, broken pottery against pebbles
  dabancheng: { game: 'P1M6S5GiWi8iNex3IHgH3vH3URCV99Zh', scene: 'loess', pieces: 'shard' },
  ningxia: { game: 'PZZoCoFKSnhAyv0hQw1xqPxV2a7Gzo54NAbA' },
  tongguan: { game: 'PFkHNZV2TVWdXpiSZZlhJL' },
  // eleven lines in the stone floor of a cave, and nobody knows who played there
  longmen: { lines: 11, scene: 'slate' },
  // under a tree
  baqiao: { game: 'P4QOkR7G8HbluMBY3sNc0SUF5hRA2', scene: 'loess' },
  // drawn on the ground; pebbles, and bits of reed instead of twigs
  dungans: { game: 'Pw9ldQuaNdPpaD56ONHaXGo6AlSd6Am8jkftW', scene: 'loess', pieces: 'stone' },
  // there are only legends: nothing to be seen
  legends: {},
  weifang: { game: 'PD2TlaBTNHXQCvAJfhuiUyDhAJbaOYx5' },
  fifteen: { lines: 15 },
};
export const USUAL: Sight = { game: 'P4ZtUXWQsJzCUjW2E65p5i1W0hZDuEBl00ILaz' };

/** seconds to draw another board */
const DRAW = 0.9;

let turn = 0;
/** what lies there because of this page, if anything does */
let lying: Sight | null = null;

/** Shows what belongs to a record, or a usual game. */
export function visit(id: string) {
  const s = SIGHTS[id] ?? USUAL;
  if (s === lying) return;
  lying = s;
  const mine = ++turn;
  const { scene, pieces } = settings.value;
  // Another place means much to be painted, for which a slow machine would have to stop every time.
  const place = (stage.tier !== 'low' && s.scene) || scene;
  if (place !== stage.place) return void stage.setScene(place, s.pieces ?? pieces, () => mine === turn && put(s, 0));
  void stage.setPieces(s.pieces ?? pieces);
  put(s, DRAW);

  function put({ game, lines }: Sight, seconds: number) {
    const g = game && unpack(desk, game);
    if (g) {
      const go = () => mine === turn && goOnAlone(g.setup, g.actions);
      if (!lay(g.setup.rule, seconds) || !seconds) return void go();
      // The stones wait until the lines are there.
      leaveMatch();
      table.clear(g.setup.rule);
      setTimeout(go, seconds * 1000);
      return;
    }
    leaveMatch();
    const { engine } = presetById('qifang')!;
    const rule = lines ? { ...engine, cols: lines, rows: lines } : null;
    table.clear(rule ?? engine);
    lay(rule, seconds);
  }
}

/** The page has been left: the player's own place and pieces come back, and the next page finds nobody at the board. */
export function depart() {
  if (!lying) return;
  lying = null;
  turn++;
  leaveMatch();
  const { scene, pieces } = settings.value;
  if (scene !== stage.place) void stage.setScene(scene, pieces);
  else void stage.setPieces(pieces);
}
