// What is said about the game outside of it, where its own words have not come yet or never will: by a phone or a Mac,
// by the page before the program runs, and by the Android app where there can be no game. All of it is written into
// those places for every language, by `npm run texts update` for the apps (scripts/apps.ts) and by every build for the
// page (scripts/early.ts). So the files that the game fetches for a language leave these texts out, and none may stand here that
// a page of the game shows as well.
import { T, type Text } from '../i18n';

/** Said by the systems, in their own language and not in that of the game: a line of a list, and why the app asks for something. */
export const SYSTEM = {
  /** Android: what the share sheet calls the way to keep a file. */
  save: { zh: '存到手机', en: 'Save to phone' },
  /** Apple, below a question of the system: whether the game may use the camera, look for devices nearby, or add to the photos. */
  camera: { zh: '扫朋友屏上的码要用相机。不开也行，把他发来的文字粘进去就能下。', en: 'To scan the code on your friend’s screen. You can also paste the text they send instead.' },
  network: { zh: '跟连着同一个 Wi-Fi 的朋友对下，两台机器直接连。', en: 'To play with a friend on the same Wi-Fi. The two devices talk directly to each other.' },
  photos: { zh: '把棋的拓片存进相册。只往里存，不看你别的照片。', en: 'To save the rubbing of your game to your photos.' },
  /** In the small window about the app on a Mac. */
  licence: { zh: '开源软件，Apache 许可证 2.0', en: 'Open source, Apache License 2.0' },
} satisfies Record<string, Text>;

/** Said by the page itself while there is no game yet, or if there can be none. */
export const EARLY = {
  /** Below the title, when it takes longer than 6 seconds, and longer than 20. */
  wait: { zh: '还在摆，稍等。', en: 'Setting up, one moment.' },
  slow: { zh: '这台机器画得慢，得多等一阵。', en: 'This machine draws slowly. It takes a little longer.' },
  /** All the others stand on an empty page. */
  load: { zh: '东西没取全，多半是网断了。', en: 'Not everything arrived. The connection may be down.' },
  gl: {
    zh: '地面和石子要靠显卡来画，这个浏览器没让用。在浏览器设置里打开“硬件加速”，也叫“图形加速”，再重开一次；还不行就换个浏览器。',
    en: 'The ground and the stones are drawn by the graphics card, and this browser does not let the game use it. Turn on hardware (or graphics) acceleration in the browser’s settings and open the game again, or try another browser.',
  },
  old: { zh: '这个浏览器太旧，摆不开这盘棋。换个新一点的再来，Chrome、Edge、Firefox、Safari 都行。', en: 'This browser is too old for the game. A recent Chrome, Edge, Firefox or Safari will do.' },
  /** The game as a file on a computer with Windows, where a double click may open a browser of 2015. */
  edge: {
    zh: '这个浏览器太旧，摆不开这盘棋。用电脑自带的 Edge 就行：在这个文件上点右键，选“打开方式”，再选 Microsoft Edge。',
    en: 'This browser is too old for the game. The Edge that comes with Windows will do: right-click this file, choose “Open with”, then Microsoft Edge.',
  },
  wechat: { zh: '微信里摆不开这盘棋。点右上角的“···”，在浏览器里打开。', en: 'The game cannot run inside WeChat here. Tap ··· at the top right and open it in your own browser.' },
  script: { zh: '这个浏览器关着 JavaScript，打开了才能下。', en: 'JavaScript is switched off in this browser. The game needs it.' },
} satisfies Record<string, Text>;

/** Where somebody sees the game as a file, but nothing can run: a phone shows a mere preview of it. The first line is a heading. */
export const preview = (site: string): Text =>
  T(
    '这里只能看，下不了棋\n苹果手机、平板：点这个网址，到 Safari 里下 {site}\n安卓手机：退回去，再点一下这个文件，选浏览器打开\n电脑：双击这个文件',
    'This is only a preview\niPhone, iPad: play it in Safari, at {site}\nAndroid: go back, tap the file again and choose a browser\nComputer: double-click the file',
    { site },
  );

/**
 * Android, where the game cannot start. `name` is the part of the system that draws web pages, as this phone calls it,
 * `version` the one that is there, and `oldest` the first that will do.
 */
export const notices = (name: string, version: string, oldest: string) =>
  ({
    missing: T('丢方要靠“{name}”画出棋盘。这部手机上没有它，或者它正在更新。等一会儿再打开；还不行，就到应用商店里装上。', 'Diufang draws its board with “{name}”. It is not on this phone, or it is being updated right now. Try again in a moment. If that does not help, install it from your app store.', { name }),
    outdated: T(
      '丢方要靠手机里的“{name}”画出棋盘。它现在是第 {version} 版，太旧了，要第 {oldest} 版以上。到应用商店里把它更新了，商店里没有，就更新手机系统。完了再打开就能下。',
      'Diufang draws its board with “{name}”, which is already on your phone. Version {version} is too old for that; it takes {oldest} or newer. Update it in your app store or, if it is not there, update the phone’s system. Then open the game again.',
      { name, version, oldest },
    ),
    graphics: { zh: '丢方的地面和石子是立体的，要用 OpenGL ES 3.0 来画，这部手机的显卡没有。得换一部新些的手机才能下。', en: 'The ground and the stones are drawn in 3D with OpenGL ES 3.0, which the graphics chip of this phone does not have. The game needs a newer phone.' },
    broken: T('游戏没打开。关掉再开一次。还不行，就把手机重启一下，或者到应用商店里更新“{name}”。', 'The game did not start. Close it and open it again. If that does not help, restart the phone, or update “{name}” in your app store.', { name }),
    /** the button that opens the app store */
    update: { zh: '去更新', en: 'Update' },
  }) satisfies Record<string, Text>;
