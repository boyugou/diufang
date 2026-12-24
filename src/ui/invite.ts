import { change, kept, records, settings } from '../game/store';
import { placeFor } from '../game/season';
import { follow } from '../game/world';
import { L, tr, type Text } from '../i18n';
import { yes } from '../readers';
import type { SceneId } from '../scene/types';
import { speaking, toast } from './toast';

const WHY: Record<Exclude<SceneId, 'loess'>, Text> = {
  snow: { zh: '正是落雪的时节，咱也能在雪地里下。', en: 'It is the time of snow. We can play in it, too.' },
  lamp: { zh: '天黑了，能点上油灯接着下。', en: 'It is dark outside. We can light the lamp and play on.' },
  slate: { zh: '天暖和了，能坐到石桌跟前下。', en: 'It is warm now. We can sit down at the stone table.' },
  brick: { zh: '院子里正舒坦，能搬到砖地上下。', en: 'It is pleasant in the yard now. We can play on the bricks.' },
};

const invited = kept('invited', false, yes);
/**
 * Once, after somebody's first games: there are other places than the field, and one of them would be right just now.
 * Whoever goes along finds the snow in winter and the lamp after dark from then on. Returns how to take it back.
 */
export function invite() {
  const { season, scene } = settings.value;
  const place = placeFor(new Date());
  const played = records.value.filter((r) => !r.foreign && r.result.how !== 'open').length;
  if (invited.value || speaking() || !played || season || scene !== 'loess' || place === 'loess') return;
  invited.value = true;
  return toast(
    tr(WHY[place]),
    {
      label: L('换过去', 'Go there'),
      run: () => {
        change({ season: true });
        follow();
      },
    },
    12_000,
  );
}
