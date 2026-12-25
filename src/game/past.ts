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
  /** stones that lie on seven lines and stay there, row by row: `a` for whoever began, `b` for the other */
  stones?: string;
  /** the points of a shape among them, which the red thread goes around */
  tied?: number[];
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
  // the board that Salmi has drawn: all stones are down, and the pebbles have five of them in four squares
  frunze: { stones: 'ababbbb' + 'babbaaa' + 'aaabbab' + 'bbbaaba' + 'aaabaab' + 'bbabbba' + 'aabaaba', tied: [19, 25, 27, 32, 33], scene: 'loess', pieces: 'stone' },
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

  function put({ game, lines, stones, tied }: Sight, seconds: number) {
    const g = game && unpack(desk, game);
    const { engine } = presetById('qifang')!;
    const rule = g ? g.setup.rule : lines ? { ...engine, cols: lines, rows: lines } : stones ? engine : null;
    const fill = () => {
      if (mine !== turn) return;
      if (g) return goOnAlone(g.setup, g.actions);
      leaveMatch();
      table.clear(rule ?? engine, Array.from(stones ?? '', (c) => 'ab'.indexOf(c) + 1), seconds && 0.5);
      if (tied) setTimeout(() => mine === turn && stage.play([{ t: 'form', cells: tied, by: tied[0], big: true }]), 1100);
    };
    if (!lay(rule, seconds) || !seconds || !(g || stones)) return fill();
    // The stones wait until the lines are there.
    leaveMatch();
    table.clear(rule!);
    setTimeout(fill, seconds * 1000);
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
