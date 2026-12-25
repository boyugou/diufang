import { effect } from '@preact/signals';
import { stage } from '../game/world';
import type { SceneId } from '../scene/types';
import { photograph } from './portrait';

/**
 * To make another place takes a slow machine a while. Meanwhile one sees its photograph through the empty canvas, as large
 * as the window and out of focus, and then the place itself comes out of it.
 */
export function veil() {
  const { canvas } = stage;
  let turn = 0;
  const show = async (id: SceneId, mine: number) => {
    const picture = new Image();
    picture.src = photograph(id);
    await picture.decode();
    if (mine !== turn) return;
    const sheet = blurred(picture);
    // The first one is there at once, for the canvas still covers it. Any other comes over the one before.
    if (canvas.previousElementSibling) sheet.classList.add('over');
    canvas.before(sheet);
    sheet.addEventListener('animationend', () => {
      while (sheet.previousSibling) sheet.previousSibling.remove();
    });
  };
  return effect(() => {
    const id = stage.coming.value;
    turn++;
    // Without a picture, what shows through is the colour of the ground.
    if (id) show(id, turn).catch(() => {});
    else while (canvas.previousSibling) canvas.previousSibling.remove();
  });
}

/** Made small and large again by halves and doubles, which every browser can do, and faster than any filter. */
function blurred(picture: HTMLImageElement) {
  let from: CanvasImageSource = picture;
  for (const w of [80, 20, 40, 80, 160]) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: w * 0.75, className: 'coming' });
    const x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    x.drawImage(from, 0, 0, c.width, c.height);
    from = c;
  }
  return from as HTMLCanvasElement;
}
