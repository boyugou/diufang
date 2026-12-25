import './old';
import './android';
import { render } from 'preact';
import earth from './assets/fonts/earth.woff2?inline';
import { forgotten } from './game/store';
import { rulesModule } from './game/wasm';
import { boot, shown, stage } from './game/world';
import { chosenLang, L } from './i18n';
import { keep } from './pwa';
import { speak } from './speak';
import { App } from './ui/app';
import { arrive } from './ui/arrive';
import { toast } from './ui/toast';
import { ask, missed } from './ui/tongues';
import './ui/ui.css';

declare global {
  interface Window {
    /** Defined in index.html: covers the page with a plain message, in the language of whoever reads it. */
    trouble(kind: 'old' | 'gl' | 'load'): void;
  }
}

/** Whether this browser lets the page store anything; some do not for files or in private windows. */
function remembers() {
  try {
    localStorage.setItem('diufang.try', '');
    localStorage.removeItem('diufang.try');
    return true;
  } catch {
    return false;
  }
}

/**
 * A graphics card is taken away from a page when the system wants its memory, or when its driver has crashed, and the
 * browser gives it back by itself. Where it does not, the ground stays empty, and somebody has to say why.
 */
function minded() {
  let timer = 0;
  const wait = () => {
    clearTimeout(timer);
    // It is not given back to a page that nobody sees.
    timer = window.setTimeout(() => (document.hidden ? wait() : window.trouble('gl')), 5000);
  };
  stage.canvas.addEventListener('webglcontextlost', wait);
  stage.canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    document.getElementById('trouble')?.remove();
  });
}

async function start() {
  void rulesModule();
  // The title is carved from this face.
  const face = new FontFace('Earth', `url(${earth})`);
  document.fonts.add(await face.load());
  const host = document.getElementById('stage')!;
  const greet = arrive();
  const tongue = chosenLang();
  // Whatever language somebody has chosen, the first thing they see is in it.
  const [came] = await Promise.all([!tongue || speak(tongue), boot(host)]);
  render(<App />, document.getElementById('app')!);
  // While the graphics card gets ready, the page lays out its stones.
  await Promise.all([stage.ready(), stage.drawn()]);
  host.dataset.ready = '';
  shown.value = true;
  minded();
  ask();
  setTimeout(() => document.getElementById('cover')!.remove(), 1000);
  const recall = forgotten();
  if (recall) {
    const again = () => {
      recall();
      location.reload();
    };
    toast(L('都清掉了，跟头一回来一样', 'Everything is erased'), { label: L('拿回来', 'Bring it back'), run: again }, 15_000);
  }
  greet?.();
  if (tongue && !came) missed(tongue);
  if (!remembers()) {
    toast(L('这里存不住东西，关了页面，下过的棋就没了。', 'Nothing can be stored here, so your games are gone once you close the page.'), { label: L('知道了', 'Fine'), run: () => {} });
  }
  // Nothing that is only for next time may get in the way of the first game.
  setTimeout(() => void keep().catch(() => {}), 4000);
}

start().catch((e) => {
  window.trouble(/webgl/i.test(String(e)) ? 'gl' : 'load');
  // The Android app has its own words for this, and hears of it as an error.
  throw e;
});
