import { computed, effect, signal } from '@preact/signals';
import { kept, records, settings } from './game/store';
import { match, shown } from './game/world';
import { L } from './i18n';
import { launch } from './launch';
import { yes } from './readers';
import { fetched } from './speak';
import { go } from './ui/route';
import { toast } from './ui/toast';
import { wechat } from './wechat';

/** Opens the browser's own question whether to install the game, while the browser offers that. */
export const install = signal<(() => void) | null>(null);
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  install.value = () => {
    install.value = null;
    void (e as Event & { prompt(): Promise<void> }).prompt();
  };
});

declare global {
  interface Navigator {
    /** Only on iPhones and iPads: whether the page was opened from the home screen. */
    readonly standalone?: boolean;
  }
}
const { userAgent, maxTouchPoints } = navigator;
// Without a manifest, which index.html keeps from iPhones and iPads, those say that they show a tab like any other.
const alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const inTab = location.protocol === 'https:' && !wechat && !alone;
// Others name themselves behind it.
const safari = /Mac.* Version\/\S+ (Mobile\/\S+ )?Safari\/\S+$/.test(userAgent);
/**
 * Apple's devices offer nothing to a page; there the player has to find the way through the menus, to the home
 * screen or to the Dock.
 */
export const byHand = !inTab ? null : /iP(hone|ad|od)/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1) ? 'home' : safari ? 'dock' : null;
/** In a tab, Safari erases what a page has stored when the player has been away for long. docs/development.md says more. */
export const forgetful = inTab && safari;

let held = false;
/** Asks the browser to hold on to the games when the disk is full. All of them decide that by themselves, only Firefox would ask the player. */
function hold() {
  if (held || wechat || window.phone || /Firefox/.test(userAgent)) return;
  held = true;
  void navigator.storage?.persist?.().catch(() => {});
}

const offered = kept('offered', false, yes);
/** Tells somebody who has finished a few games that this one can be kept on the device. Nobody is told twice. */
export function offer() {
  const played = records.value.filter((r) => !r.foreign && r.result.how !== 'open').length;
  if (played) hold();
  if (offered.value || played < 3 || !(install.value || byHand || wechat)) return;
  offered.value = true;
  if (wechat) toast(L('想常下：点右上角的“···”，在浏览器里打开。微信退出账号，这里下过的棋就没了。', 'To keep Diufang at hand, tap ··· at the top right and open it in your browser. Games played here are gone once you log out of WeChat.'), undefined, 12_000);
  else if (install.value) toast(L('丢方能装到这台机器上，没有网也能下。', 'Diufang can be installed. Then it plays without a connection, too.'), { label: L('装上', 'Install'), run: install.value }, 15_000);
  else if (!forgetful) toast(L('想常下：在 Safari 里打开，挨个点“…”“共享”“查看更多”“添加到主屏幕”，哪个没有就跳过去。头一回从那搭打开要连着网，往后没有网也能下。', 'To keep Diufang at hand, open it in Safari and tap …, Share, View More and Add to Home Screen in turn; skip what is not there. The first time you open it from there takes a connection; after that it plays without one.'), undefined, 15_000);
  else if (byHand === 'home') toast(L('隔得久了没来，Safari 会把棋清掉。放到主屏幕上就留得住，先头下过的也跟着过去。', 'After a while away, Safari erases your games. On the home screen they stay, and those you have played come along.'), { label: L('咋放', 'Show me'), run: () => go('moving', 'home') }, 15_000);
  else toast(L('隔得久了没来，Safari 会把棋清掉；放到程序坞上，往后的就留得住。在菜单“文件”里点“添加到程序坞”，没有的话，换个浏览器下。头一回从程序坞打开，要连着网。', 'After a while away, Safari erases your games. Those you play from the Dock stay: choose Add to Dock in the File menu, or if it is not there, play in another browser. The first time you open it from the Dock takes a connection.'), undefined, 15_000);
}

// The frame that a phone or a window puts around the page has the colour of the ground, which
// index.html knows for every place.
const place = computed(() => settings.value.scene);
effect(() => {
  const html = document.documentElement;
  html.dataset.scene = place.value;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(html).getPropertyValue('--ground').trim());
});
// Since iOS 26, iPhones and iPads look elsewhere: at what is fixed to the upper and the lower edge of the page, and only
// when something comes there or goes. So a line in the colour of the ground appears there for a moment. At the beginning
// that has to wait until the cover is gone, which lies over everything.
effect(() => {
  if (navigator.standalone === undefined || window.phone || !shown.value || !place.value) return;
  const line = (side: 'top' | 'bottom') => {
    const edge = document.body.appendChild(document.createElement('i'));
    edge.className = 'edge';
    edge.style[side] = '0';
    requestAnimationFrame(() => setTimeout(() => edge.remove(), 200));
  };
  setTimeout(() => (line('top'), line('bottom')), document.getElementById('cover') ? 1100 : 0);
});

/** Keeps the game for times without a connection, and says so when there is a new version of it. */
export async function keep() {
  if (byHand === 'home') launch();
  const here = navigator.serviceWorker;
  // The Android app and the single file have everything with them.
  if (!import.meta.env.PROD || import.meta.env.MODE === 'single' || window.phone || !here) return;
  // On the first visit a language may have come before there was anybody to keep it.
  if (!here.controller) here.addEventListener('controllerchange', () => fetched.forEach((url) => void fetch(url)), { once: true });
  const reg = await here.register('./sw.js');

  const next = signal<ServiceWorker | null>(null);
  const look = () => {
    reg.installing?.addEventListener('statechange', look);
    // Without a controller this is the first visit, and nothing is newer than anything.
    if (here.controller) next.value = reg.waiting;
  };
  reg.addEventListener('updatefound', look);
  look();
  // An installed game can stay open for days.
  let asked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || Date.now() - asked < 3600e3) return;
    asked = Date.now();
    reg.update().catch(() => {});
  });

  effect(() => {
    const w = next.value;
    const m = match.value;
    if (!w || (m && !m.idle && !m.result.value)) return;
    next.value = null;
    toast(L('有新的一版了。', 'There is a new version.'), {
      label: L('换上', 'Switch to it'),
      run: () => {
        // It may have taken over already, at the wish of another window.
        if (w.state === 'activated') return location.reload();
        here.addEventListener('controllerchange', () => location.reload(), { once: true });
        w.postMessage('take over');
      },
    });
  });
}
