// The page's end of the line to the app; Game.swift has the other. It runs before anything of the page does, and gives
// it the `phone` that the Android app gives it (src/android.ts). `app` is what Swift knows at this moment.
(app) => {
  const tell = (name, ...what) => webkit.messageHandlers.app.postMessage([name, ...what]);

  // The app keeps the games and the settings (Store.swift). The page finds them where it always does.
  const ours = (key) => key.startsWith('diufang.');
  const mine = () => Object.fromEntries(Object.entries(localStorage).filter(([key]) => ours(key)));
  if (app.kept) {
    for (const key of Object.keys(mine())) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(app.kept)) localStorage.setItem(key, value);
  } else tell('all', mine());
  const { setItem, removeItem } = Storage.prototype;
  Storage.prototype.setItem = function (key, value) {
    if (this === localStorage && ours(key)) tell('set', key, value);
    setItem.call(this, key, value);
  };
  Storage.prototype.removeItem = function (key) {
    if (this === localStorage && ours(key)) tell('set', key, null);
    removeItem.call(this, key);
  };

  // What the system lays over the page opens where it was touched last.
  let last = [0, 0];
  addEventListener('pointerup', (e) => (last = [e.clientX, e.clientY]), true);

  const { clipboard } = navigator;
  const [writeText, readText] = [clipboard.writeText, clipboard.readText].map((f) => f.bind(clipboard));
  if (app.spatial) window.spatialBoard = (position) => tell('spatial', JSON.stringify(position));
  window.phone = {
    way: () => app.way,
    insets: () => app.insets,
    ready() {},
    failed() {},
    at: (deep, full, scene) => tell('at', deep, full, scene),
    awake: (on) => tell('awake', on),
    canVibrate: () => false,
    vibrate() {},
    share: (title, text, name, type, bytes) => tell('share', text, name, bytes, ...last),
    keep: (name, type, bytes) => tell('keep', bytes),
    copy: writeText,
    // WebKit asks with a small bubble. An app that looks by itself brings up a dialog of the system. So does WebKit when
    // the text was copied in Safari, and then it refuses, even if the player has said yes. In that case the app looks.
    paste: () => readText().catch(async (no) => (await tell('paste')) ?? Promise.reject(no)),
  };

  // Nothing here behaves like a page in a browser: pictures are not dragged out, and two fingers do not enlarge it.
  addEventListener('dragstart', (e) => e.preventDefault());
  addEventListener('contextmenu', (e) => e.target.closest('input, textarea') || e.preventDefault());
  addEventListener('DOMContentLoaded', () => {
    document.querySelector('meta[name=viewport]').content += ', maximum-scale=1, user-scalable=no';
    requestAnimationFrame(() => requestAnimationFrame(() => tell('painted')));
  });
}
