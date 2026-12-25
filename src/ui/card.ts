import { computed, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { L } from '../i18n';
import { reachable } from '../net/share';
import { fixed, wechat } from '../wechat';
import { on, passable, route, type Page } from './route';

// Every browser can pass on the page it is showing, with its title and its address. In a chat of WeChat the
// two make a card, and that is how most things go from hand to hand there.

const at = computed(() => `${route.value.page}/${route.value.id ?? ''}`);
const opened = at.peek();
const card = signal<{ at: string; name: string; address?: string | null } | null>(null);

/** What the page is called at the moment. */
export const title = computed(() => {
  const c = card.value;
  // A card must not promise what its address does not hold.
  if (c?.at === at.value && !(fixed && c.at !== opened && c.address !== opened)) return c.name;
  // In a chat the bare name says little to somebody who has never heard it.
  return wechat ? L('丢方：关中的地头棋', 'Diufang, a game from the fields of Guanzhong') : L('丢方', 'Diufang');
});

/**
 * What this page is to somebody else, if it is anything: a name and, where its own address means nothing
 * on another device, one that does.
 */
export function useCard(page: Page, id: string | undefined, name: string | null, address?: string | null) {
  const here = at.value;
  // A page that is leaving stays on screen a little longer. By then name and address are the next one's.
  const shown = on(page, id);
  useEffect(() => {
    if (shown) card.value = name === null ? null : { at: here, name, address };
  }, [shown, here, name, address]);
  useEffect(() => {
    // Whoever goes back quickly may be somewhere else by now. Our own apps find their way back by the address alone.
    if (shown && at.peek() === here && address && reachable()) passable(address);
  }, [shown, here, address]);
}
