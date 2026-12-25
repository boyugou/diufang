import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { stage, table } from '../game/world';
import { rtl } from '../i18n';
import { route, type Page } from './route';

/** Whether the last thing pressed was a key. Then the focus goes along to whatever opens. */
let typing = false;
window.addEventListener('keydown', () => (typing = true), true);
window.addEventListener('pointerdown', () => (typing = false), true);
export const byKey = () => typing;

/** What Escape puts away, the latest last. */
const layers: { page: Page; shut: () => void }[] = [];

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
  const at = document.activeElement;
  const top = layers.filter((l) => l.page === route.value.page).pop();
  if (at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && at.type === 'text')) at.blur();
  else if (top) top.shut();
  else return;
  e.preventDefault();
});

/** Escape does this for as long as the component is there and `on`, unless something newer wants it first. */
export function useEscape(shut: () => void, on = true) {
  const latest = useRef(shut);
  latest.current = shut;
  useEffect(() => {
    if (!on) return;
    // A page that is leaving stays on screen a little longer, but has no say any more.
    const layer = { page: route.value.page, shut: () => latest.current() };
    layers.push(layer);
    return () => void layers.splice(layers.indexOf(layer), 1);
  }, [on]);
}

/** Leaves a page with a board. A stone that was picked up is put down first, and whoever has come closer sees all of it again. */
export const useWayOut = (leave: () => void, on = true) => useEscape(() => void (table.key('cancel') || stage.whole() || leave()), on);

/** What was opened by a key takes the focus, unless something in it has it already, and gives it back when it goes. */
export function useFocus(box: RefObject<HTMLElement | null>, first = 'button') {
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!typing || box.current!.contains(before)) return;
    box.current!.querySelector<HTMLElement>(first)?.focus();
    return () => before?.focus();
  }, []);
}

/** Where an arrow key leads among things that stand in rows of `cols`, in the order in which one reads them. */
export function arrow(key: string, cols = 0): number {
  const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[key] ?? 0;
  return rtl() && /t$/.test(key) ? -by : by;
}

/** Up and down go from one button to the next. Where these stand in columns, left and right go from one column to another. */
export function walk(e: KeyboardEvent & { currentTarget: HTMLElement }) {
  const { gridAutoFlow, gridTemplateRows } = getComputedStyle(e.currentTarget);
  const column = gridAutoFlow === 'column' ? gridTemplateRows.split(' ').length : 0;
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key] ?? arrow(e.key) * column;
  if (!by || e.defaultPrevented) return;
  e.preventDefault();
  e.stopPropagation();
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  all[at < 0 ? 0 : (at + by + all.length) % all.length]?.focus();
}
