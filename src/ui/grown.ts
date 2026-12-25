/**
 * How many pixels of the window one pixel of the interface covers. A large screen shows what a laptop
 * shows, only larger, instead of small plaques in its corners. What `getBoundingClientRect` and the
 * pointer say is in pixels of the window; `offsetWidth`, `scrollTop` and the style sheets count those
 * of the interface.
 */
export let grown = 1;

/**
 * The narrowest phones there are, in pixels. Whoever has the browser enlarge its pages, for want of glasses, has fewer:
 * there the interface is that wide all the same, and everything in it still larger than without.
 */
const NARROWEST = 320;

/** Browsers from before 2024 mix the two kinds of pixels up when they zoom. There everything keeps its size. */
function tells(): boolean {
  // The style sheet has another way for Firefox.
  if (CSS.supports('-moz-appearance', 'none')) return true;
  const probe = document.body.appendChild(document.createElement('div'));
  probe.style.cssText = 'position: absolute; width: 10px; zoom: 2';
  const { width } = probe.getBoundingClientRect();
  probe.remove();
  return width === 20;
}

/** The outer size of the window does not change when somebody zooms in with the browser: that has to stay visible. */
function fit() {
  const wanted = Math.min(outerWidth / 1500, outerHeight / 860);
  const room = Math.min(innerWidth / 1300, innerHeight / 640);
  const least = Math.min(1, document.documentElement.clientWidth / NARROWEST);
  grown = Math.max(least, Math.min(2.5, Math.floor(Math.min(wanted, room) * 20) / 20));
  document.documentElement.style.setProperty('--grown', String(grown));
}

if (tells()) {
  fit();
  window.addEventListener('resize', fit);
}
