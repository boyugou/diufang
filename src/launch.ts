/**
 * What an iPhone or iPad shows between the tap on the icon and the first sight of the page. Otherwise that is white.
 *
 * Safari takes this picture along when somebody puts the game on the home screen. It has to be as large as the
 * screen, one for each way of holding the device, and on iOS 26.5 it only counts beside the old tag in index.html,
 * apple-mobile-web-app-capable. Ours is the bare ground, and the system lets the cover fade in over it. More of the
 * cover would jump, because nothing here knows how far down the page will begin there.
 */
export function launch() {
  // Both stay the same when the device is turned.
  const { width, height } = screen;
  const canvas = document.createElement('canvas');
  for (const [way, across, down] of [['portrait', width, height], ['landscape', height, width]] as const) {
    canvas.width = across * devicePixelRatio;
    canvas.height = down * devicePixelRatio;
    const g = canvas.getContext('2d')!;
    // On the home screen the game begins without settings, so on the first of its grounds.
    g.fillStyle = '#cdae84';
    g.fillRect(0, 0, canvas.width, canvas.height);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'apple-touch-startup-image', media: `(orientation: ${way})`, href: canvas.toDataURL() }));
  }
  // Safari holds on to the memory otherwise.
  canvas.width = canvas.height = 0;
}
