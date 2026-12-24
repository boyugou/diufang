import { merge, open, sumOf } from '../game/archive';
import { arrived } from '../game/store';
import { L } from '../i18n';
import { go, route } from './route';
import { toast } from './toast';
import { luggage } from './words';

/**
 * An icon on the home screen of an iPhone opens the address of the page it was made on, and everything that was
 * played in Safari may be in there: see moving.tsx. The first time, the game takes it out. Returns how to tell the
 * player about it, once there is somebody to read that.
 */
export function arrive(): (() => void) | null {
  // A page that was loaded again has a state, and is where the player left it.
  if (!navigator.standalone || history.state) return null;
  const { page, id: code } = route.value;
  // Whoever comes from the home screen begins at the beginning, wherever the icon was made.
  go('home', undefined, true);
  if (page !== 'moving' || !code || arrived.value === sumOf(code)) return null;
  arrived.value = sumOf(code);
  const a = open(code);
  const came = typeof a === 'string' ? a : merge(a);
  if (typeof came === 'string')
    return () =>
      toast(
        L('先头下过的棋没跟过来。在 Safari 里到“设置”里点“搬家”，拷成文字，再到这边粘上。', 'Your games did not come along. In Safari, go to Settings, Move to another device, copy them as text, and paste it here.'),
        { label: L('搬来', 'Bring in'), run: () => go('moving') },
        20_000,
      );
  return came.games || came.puzzles ? () => toast(L('先头的都跟过来了：{things}', 'All of it came along: {things}', { things: luggage(came) }), undefined, 6000) : null;
}
