import { effect } from '@preact/signals';
import { handheld } from './device';
import { fills, route } from './ui/route';

// WeChat opens links in a browser of its own, and that is where most people in China will see this game
// first. It looks like any other, but some of its doors are shut, and it does not say so. What is known
// about it, and from whom, is in docs/wechat.md.

const { userAgent } = navigator;
export const wechat = /MicroMessenger/i.test(userAgent);
/** On a phone the page is gone as soon as one goes back to the chats. At a desk it has a window of its own. */
export const closes = wechat && handheld();
/** On iPhones its menu passes on the address that was opened first, wherever one has got to since. */
export const fixed = wechat && /iP(hone|ad|od)/.test(userAgent);

// Asked only when it matters, because the Android app puts functions of its own in the place of these.
/** There is a share sheet. On iPhones WeChat may have one as well, but nobody has said so. */
export const canShare = () => 'share' in navigator && !wechat;
/** The clipboard can be read without the keyboard. */
export const canPaste = () => !!navigator.clipboard?.readText && !wechat;
/** Files can be saved and opened. */
export const canFile = !wechat;

if (wechat) settle();

function settle() {
  const html = document.documentElement;
  // For the style sheet: no menus where somebody holds a stone, and no page that gives way when it is pulled.
  html.dataset.wechat = '';
  // A new window may never open. The page itself always goes there, and back again.
  document.addEventListener('click', (e) => (e.target as Element).closest('a[target]')?.removeAttribute('target'), true);

  // WeChat has a text size of its own, up to twice the usual. As in the Android app, pages for reading follow
  // it as far as they can, and those that fill the screen do not.
  const app = document.getElementById('app')!;
  const ruler = document.body.appendChild(document.createElement('span'));
  ruler.textContent = '国';
  ruler.style.cssText = 'position: absolute; visibility: hidden; font: 100px/1 sans-serif';
  /** How much larger than it is written down text comes out. */
  const size = (adjust: string) => {
    ruler.style.setProperty('-webkit-text-size-adjust', adjust);
    return ruler.offsetWidth / 100;
  };
  const fit = () => {
    const wanted = fills(route.value) ? 1 : Math.max(1, Math.min(1.3, size('')));
    // On iPhones this takes the place of what WeChat has set, on Android it comes on top.
    const adjust = `${(100 * wanted) / size('100%')}%`;
    app.style.setProperty('-webkit-text-size-adjust', adjust);
    // An older engine takes no notice.
    html.style.setProperty('--zoom', String(Math.max(1, size(adjust))));
    size('');
  };
  effect(fit);
  new ResizeObserver(fit).observe(ruler);
}
