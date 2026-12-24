import { effect } from '@preact/signals';
import { audio } from './audio';
import { handheld } from './device';
import { settings } from './game/store';
import { match } from './game/world';
import { L } from './i18n';
import type { SceneId } from './scene/types';
import { back, fills, route } from './ui/route';
import { toast } from './ui/toast';

/**
 * What an app offers to the page inside it. The other half is android/java/Main.java, and apple/App/bridge.js.
 * In a browser there is no such thing, and of all this only the vibration remains.
 */
interface Phone {
  /** How far the system bars and the camera reach in: top, right, bottom, left, in pixels. Empty where the page knows by itself. */
  insets(): string;
  /** After the app was closed in the background: the addresses that led to this one, which comes last. */
  way(): string;
  /** The first picture is there. */
  ready(): void;
  failed(why: string): void;
  /** Whether there is a page to go back to, whether the system bars should go, and the ground the player has chosen. */
  at(deep: boolean, full: boolean, scene: SceneId): void;
  awake(on: boolean): void;
  canVibrate(): boolean;
  vibrate(kind: keyof typeof TOUCH): void;
  share(title: string, text: string, name: string, type: string, base64: string): void;
  /** Puts a picture into the gallery. False where the app may not do that. */
  keep(name: string, type: string, base64: string): boolean | Promise<boolean>;
  copy(text: string): void;
  paste(): string | Promise<string>;
}
declare global {
  interface Window {
    phone?: Phone;
    /** Called by the app: the back button, and system bars that come and go. */
    onBack?(): void;
    onInsets?(px: string): void;
  }
}
const { phone } = window;

// ---- vibration ----

/** Whether this device can vibrate, so that it makes sense to offer it. */
export const canVibrate = phone ? phone.canVibrate() : 'vibrate' in navigator && handheld();

/** A stone that lands, a square that closes, a whole line: ms on, off, on. The app has finer means. */
const TOUCH = { place: [14], form: [12, 45, 12, 45, 30], line: [12, 45, 12, 45, 60] };

if (canVibrate) {
  // What the hand feels, the ear hears at the same moment, so one follows the other.
  const play = audio.play.bind(audio);
  audio.play = (name, o) => {
    play(name, o);
    if (!(name in TOUCH) || !settings.value.haptics || match.value?.idle || match.value?.watching) return;
    const kind = name as keyof typeof TOUCH;
    if (phone) phone.vibrate(kind);
    else navigator.vibrate(TOUCH[kind]);
  };
}

// ---- the app ----

if (phone) settle(phone);

function settle(app: Phone) {
  const html = document.documentElement;
  html.style.setProperty('-webkit-user-select', 'none');
  window.onInsets = (px) => px.split(' ').forEach((n, i) => html.style.setProperty(`--safe-${'trbl'[i]}`, `${n}px`));
  const px = app.insets();
  if (px) window.onInsets(px);

  // Android closes what it has no memory left for. Opened again, the app begins on the same page, and
  // here it gets back what lay behind that page, in the form ui/route.ts keeps it.
  const way = app.way();
  if (way) way.split(' ').forEach((at, i, all) => (i ? history.pushState({ from: all[i - 1] }, '', at) : history.replaceState(null, '', at)));

  const failed = (e: ErrorEvent | PromiseRejectionEvent) => {
    // An event without an error is a remark of the browser, such as the one on observed sizes.
    if ('reason' in e || e.error) app.failed(String('reason' in e ? e.reason : e.message));
  };
  window.addEventListener('error', failed);
  window.addEventListener('unhandledrejection', failed);
  new MutationObserver((_, o) => {
    o.disconnect();
    window.removeEventListener('error', failed);
    window.removeEventListener('unhandledrejection', failed);
    app.ready();
    // Here nobody has to touch the page first.
    audio.unlock();
  }).observe(document.getElementById('stage')!, { attributes: true, attributeFilter: ['data-ready'] });

  // Back closes an open menu before it leaves the page.
  window.onBack = () => {
    const menu = document.querySelector<HTMLElement>('.page:not([data-leaving]) [aria-expanded="true"]');
    if (menu) menu.click();
    else back();
  };
  effect(() => {
    app.at(route.value.page !== 'home', fills(route.value), settings.value.scene);
  });

  // The screen stays on while a clock runs, and while somebody holds a wake lock. A WebView has
  // none of its own; like a real one, ours ends when the page is hidden.
  const locks = new Set<object>();
  let timed = false;
  const awake = () => app.awake(timed || locks.size > 0);
  effect(() => {
    const m = match.value;
    timed = !!m?.setup.clock && !m.paused.value && !m.result.value;
    awake();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) locks.clear();
    awake();
  });
  const request = async () => {
    const lock = { release: async () => (locks.delete(lock), awake()) };
    locks.add(lock);
    awake();
    return lock;
  };

  const share = async ({ title = '', text = '', url = '', files: [f] = [] }: ShareData = {}) => {
    app.share(title, [text, url].filter(Boolean).join('\n'), f?.name ?? '', f?.type ?? '', f ? await base64(f) : '');
  };
  const own = (on: object, key: string, value: unknown) => Object.defineProperty(on, key, { configurable: true, value });
  own(navigator, 'wakeLock', { request });
  own(navigator, 'share', share);
  own(navigator, 'canShare', () => true);
  // A WebView refuses both, whatever the player does.
  own(navigator.clipboard, 'writeText', async (text: string) => app.copy(text));
  own(navigator.clipboard, 'readText', async () => app.paste());

  // A WebView cannot download. Pictures go to the gallery, and everything else, or a picture that
  // cannot, to the share sheet, from where it can be saved as well.
  const hand = async (a: HTMLAnchorElement) => {
    const blob = await (await fetch(a.href)).blob();
    if (blob.type.startsWith('image/') && (await app.keep(a.download, blob.type, await base64(blob)))) toast(L('存到相册了', 'Saved to your pictures'));
    else await share({ files: [new File([blob], a.download, { type: blob.type })] });
  };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) void hand(this);
    else click.call(this);
  };
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[download]');
    if (!a) return;
    e.preventDefault();
    void hand(a);
  });
}

const base64 = (f: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(',')[1] ?? '');
    r.onerror = () => fail(r.error);
    r.readAsDataURL(f);
  });
