// Photographs the places for the interface, all of them from the same seat. Run after changing what is in one, for all of them or only some:
//
//   node scripts/places.mjs [place …]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

/** Three pixels for each point that the largest of them takes on a phone. */
const [WIDTH, HEIGHT] = [336, 252];
/** Bytes that one may have, or all of them together would be in the way of whoever opens the page without having seen it before. */
const MOST = 14_800;
/** The camera: over which point of the ground, from how far, from which side and how high, and how much it sees. So low that there is more to see than the board: the roller, the window, the lanterns. */
const SEAT = [-0.2, -1.7, 12, -15, 21, 32];
/** The second at which it is taken. Two drops are falling from the eaves then, and a third one strikes the water. */
const MOMENT = 31.1;
/** Pebbles that have closed a square, and twigs that came too late. */
const STONES = [0, 2, 0, 0, 1, 0, 1, 1, 0, 0, 2, 1, 1, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/assets/places');
mkdirSync(out, { recursive: true });
const server = await createServer({ root, server: { port: 0, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
// Drawn larger and scaled down, which shows more of a thin twig than its few pixels would.
const page = await browser.newPage({ viewport: { width: WIDTH * 3, height: HEIGHT * 3 }, deviceScaleFactor: 1 });
await page.goto(server.resolvedUrls.local[0] + 'dev/stage.html#cols=5&rows=5&n=0');
await page.waitForFunction(() => window.stage, null, { timeout: 60_000 });
const some = process.argv.slice(2);
let all = 0;
for (const id of some.length ? some : ['loess', 'wheat', 'slate', 'brick', 'shore', 'rain', 'snow', 'kang', 'lamp', 'lantern']) {
  const url = await page.evaluate(
    async ([id, seat, moment, cells, w, h, most]) => {
      const { stage } = window;
      const { pose } = await import('/src/scene/camera.ts');
      const from = pose(...seat);
      stage.goal = () => from;
      stage.arrange({ cells, hand: [9, 9], lost: [0, 0] });
      await stage.setScene(id);
      await stage.ready();
      stage.reframe(0);
      await stage.env.ready();
      await stage.drawn();
      // From here on time runs only as far as the chosen moment.
      stage.renderer.setAnimationLoop(null);
      for (let i = 60; i >= 0; i--) stage.env.update(1 / 60, moment - i / 60);
      stage.renderer.render(stage.scene, stage.camera);
      const picture = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const x = picture.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(stage.canvas, 0, 0, w, h);
      stage.renderer.setAnimationLoop((t) => stage.frame(t));
      for (let quality = 0.86; ; quality -= 0.03) {
        const url = picture.toDataURL('image/webp', quality);
        if ((url.length - 23) * 0.75 <= most) return url;
      }
    },
    [id, SEAT, MOMENT, STONES, WIDTH, HEIGHT, MOST],
  );
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(join(out, `${id}.webp`), bytes);
  all += bytes.length;
  console.log(`${id.padEnd(8)}${(bytes.length / 1024).toFixed(1)} KB`);
}
console.log(`together ${(all / 1024).toFixed(0)} KB`);
await browser.close();
await server.close();
