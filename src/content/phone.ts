// What a phone or a Mac says about the game by itself, in the language of its system and not in that of the game: a
// line of a list, and why the app asks for something. No page shows any of it. `npm run texts update` writes it into
// the apps, to where each system looks for it: see scripts/apps.ts.
import type { Text } from '../i18n';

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
