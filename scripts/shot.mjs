// Screenshots of the running dev server, on the real GPU.
//
//   node scripts/shot.mjs <path> <out.png> [--size 1440x900] [--dpr 2] [--wait 1500] [--touch]
//        [--js "expression run in the page"] [--then 600] [--clip x,y,w,h] [--frames 8 --every 120]
//
// <path> is relative to the dev server, e.g. "/" or "/dev/pieces.html#stone".
// --frames writes out-0.png, out-1.png, … for judging motion.
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? fallback : args[i + 1];
};
const [path, out] = args;
const [width, height] = opt('size', '1440x900').split('x').map(Number);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: Number(opt('dpr', 2)),
  hasTouch: args.includes('--touch'),
  isMobile: args.includes('--touch'),
});
page.on('console', (m) => {
  if (m.type() !== 'debug') console.log(`[${m.type()}]`, m.text().slice(0, 1200));
});
page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 1200) ?? e.message));
await page.goto((process.env.BASE ?? 'http://localhost:5199') + path);
await page.waitForTimeout(Number(opt('wait', 1500)));
const js = opt('js');
if (js) {
  const r = await page.evaluate(js);
  if (r !== undefined) console.log(typeof r === 'string' ? r : JSON.stringify(r));
  await page.waitForTimeout(Number(opt('then', 600)));
}
const clip = opt('clip')?.split(',').map(Number);
const shoot = (path) => page.screenshot({ path, ...(clip && { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } }) });
const frames = Number(opt('frames', 1));
if (frames === 1) await shoot(out);
else
  for (let i = 0; i < frames; i++) {
    await shoot(out.replace(/\.png$/, `-${i}.png`));
    await page.waitForTimeout(Number(opt('every', 120)));
  }
await browser.close();
