import { change, settings } from '../game/store';
import { follow, stage } from '../game/world';
import { L, tr } from '../i18n';
import type { PieceId, SceneId } from '../scene/types';
import { Group, Pick, Switch } from './kit';
import { portrait } from './portrait';
import { PIECES, SCENES } from './words';

/** Where one plays and with what. It can be changed before a game and in the middle of one. */
export const Scenery = () => (
  <>
    <Group title={L('在哪搭下', 'Where')}>
      <Pick
        label={L('在哪搭下', 'Where')}
        cols={5}
        class="tight"
        value={settings.value.scene}
        onPick={(scene) => {
          change({ scene, season: false });
          stage.setScene(scene);
        }}
        options={(Object.keys(SCENES) as SceneId[]).map((s) => ({ value: s, label: tr(SCENES[s]) }))}
      />
      <Switch
        label={L('跟着时令换', 'Follow the season')}
        hint={L('六月上麦场，冬天在雪地，天黑了点灯', 'The threshing floor in June, snow in winter, a lamp after dark')}
        value={settings.value.season}
        onChange={(season) => {
          change({ season });
          follow();
        }}
      />
    </Group>
    <Group title={L('拿啥当子', 'Pieces')}>
      <Pick
        label={L('拿啥当子', 'Pieces')}
        cols={4}
        class="pieces"
        value={settings.value.pieces}
        onPick={(pieces) => {
          change({ pieces });
          stage.setPieces(pieces);
        }}
        options={(Object.keys(PIECES) as PieceId[]).map((p) => ({
          value: p,
          name: L('{a}对{b}', '{a} and {b}', { a: PIECES[p][0], b: PIECES[p][1] }),
          label: (
            <span class="pair">
              <img src={portrait(p, 0)} alt="" />
              <img src={portrait(p, 1)} alt="" />
            </span>
          ),
        }))}
      />
    </Group>
  </>
);
