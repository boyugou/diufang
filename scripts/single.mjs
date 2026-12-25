// The whole game as one HTML file that runs by double click: dist/diufang.html.
//
// A page opened from a disk may not fetch files or load modules and workers from files, so
// everything travels inside the page as text, and a small loader takes it out again.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { transformWithEsbuild } from 'vite';

const APART = /\.(wasm|gz)$|\/texts\/[\w-]+\.json$|\/\w+-(display|sans)\.woff2$/;
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const nameOf = (file) => file.replace(/^.*\//, '').replace(/-[\w-]{8}(?=\.\w+$)/, '');

/** Thirteen bits in two characters, where base64 has twelve. Leaves out &, < and >, which mean something in HTML. */
function toText(bytes) {
  const mark = (v) => [38, 60, 62].reduce((c, taken) => c + (c >= taken), v + 33);
  const out = Buffer.alloc(Math.ceil((bytes.length * 8) / 13) * 2);
  let [hold, bits, at] = [0, 0, 0];
  const put = () => {
    const v = hold & 8191;
    out[at++] = mark(Math.floor(v / 91));
    out[at++] = mark(v % 91);
    hold >>>= 13;
    bits -= 13;
  };
  for (const b of bytes) {
    hold |= b << bits;
    bits += 8;
    if (bits >= 13) put();
  }
  if (bits > 0) put();
  return out.toString('latin1');
}

function pack([name, bytes]) {
  const zipped = name.endsWith('.gz') ? bytes : gzipSync(bytes, { level: 9 });
  return `<script type="text/plain" data-file="${name}" data-size="${zipped.length}">${toText(zipped)}</script>\n`;
}

/**
 * What there is to read where no script runs. Tapping the file on a phone often opens a mere preview. The
 * one of the iPhone does not even show what stands in <noscript>, but it opens links, in Safari.
 */
const still = (site) => `<style>
      html:not([data-runs]) #cover { overflow: auto; }
      html:not([data-runs]) #cover img { top: 27%; }
      html:not([data-runs]) #cover p, html[data-runs] #still { display: none; }
      #still { position: absolute; top: calc(27% + min(26vw, 142px)); left: 50%; box-sizing: border-box; width: min(88vw, 480px); padding: 16px 22px 18px; color: #f5f1e9; background: #211a14; border: 5px solid #ece3d2; transform: translateX(-50%); font: 17px/1.55 "Songti SC", STSong, "Noto Serif CJK SC", SimSun, serif; }
      @media (max-height: 600px) { html:not([data-runs]) #cover img { top: 16%; width: 210px; } #still { top: calc(16% + 62px); } }
      @media (max-height: 430px) { html:not([data-runs]) #cover img { display: none; } #still { top: 14px; } }
      #still b { display: block; margin-bottom: 8px; font-size: 21px; font-weight: 400; }
      #still span { display: block; margin-top: 5px; }
      #still a { color: #ff8db4; }
      #still div + div { margin-top: 14px; padding-top: 12px; opacity: 0.75; border-top: 1px solid #6b5f52; font: 14px/1.5 Georgia, "Times New Roman", serif; }
      #still div + div b { margin-bottom: 4px; font-size: 16px; }
    </style>
    <div id="still">
      <div>
        <b>这里只能看，下不了棋</b>
        <span>苹果手机、平板：点这个网址，到 Safari 里下 <a href="${site}">${site.replace(/^https:\/\/|\/$/g, '')}</a></span>
        <span>安卓手机：退回去，再点一下这个文件，选浏览器打开</span>
        <span>电脑：双击这个文件</span>
      </div>
      <div lang="en">
        <b>This is only a preview</b>
        <span>iPhone, iPad: <a href="${site}">play it in Safari</a></span>
        <span>Android: go back, tap the file again and choose a browser</span>
        <span>Computer: double-click the file</span>
      </div>
    </div>`;

/**
 * @param {string} site address of the published game
 * @returns {import('vite').Plugin}
 */
export const single = (site) => ({
  name: 'single',
  apply: 'build',
  enforce: 'post',
  config: () => ({
    build: {
      emptyOutDir: false,
      copyPublicDir: false,
      modulePreload: false,
      cssCodeSplit: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: Infinity,
      assetsInlineLimit: (file) => !APART.test(file),
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
    // The loader answers `fetch` for these names.
    experimental: { renderBuiltUrl: (file, { hostType }) => (hostType === 'js' ? { runtime: JSON.stringify('packed:' + nameOf(file)) } : undefined) },
  }),
  async generateBundle(_, bundle) {
    // For browsers that cannot unpack anything themselves.
    const { code: zip } = await transformWithEsbuild(read('../src/engine/gunzip.ts'), 'gunzip.ts', { format: 'iife', globalName: 'zip', minify: true, target: 'chrome86', sourcemap: false });
    const files = new Map();
    let page = '';
    for (const [id, x] of Object.entries(bundle)) {
      if (id.endsWith('.html')) page = String(x.source);
      else files.set(x.type === 'chunk' ? 'app.js' : id.endsWith('.css') ? 'app.css' : nameOf(id), Buffer.from(x.code ?? x.source));
      delete bundle[id];
    }
    const packed = [...files].map(pack);
    const icon = encodeURIComponent(read('../public/icons/favicon.svg').trim());
    page = page
      .replace(/\s*<(script type="module"|link |meta (property="og:|name="twitter:))[^>]*>(<\/script>)?/g, '')
      .replace('<style>', () => `<link rel="icon" href="data:image/svg+xml,${icon}" />\n    <style>`)
      .replace(/\s*<noscript>[^]*<\/noscript>/, '')
      .replace(/<\/div>\s*<div id="app">/, (then) => `  ${still(site)}\n    ${then}`)
      .replace('</body>', () => `${packed.join('')}<script>\n${zip}${read('./single-loader.js')}</script>\n  </body>`);
    this.emitFile({ type: 'asset', fileName: 'diufang.html', source: page });
    this.info([...files.keys()].map((name, i) => `${name} ${(packed[i].length / 1024).toFixed(0)}`).join(', ') + ' KB');
  },
});
