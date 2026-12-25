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

/** @returns {import('vite').Plugin} */
export const single = () => ({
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
  // Last of all: until then Vite has not finished what it writes around `import()`.
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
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
        .replace('</body>', () => `${packed.join('')}<script>\n${zip}${read('./single-loader.js')}</script>\n  </body>`);
      this.emitFile({ type: 'asset', fileName: 'diufang.html', source: page });
      this.info([...files.keys()].map((name, i) => `${name} ${(packed[i].length / 1024).toFixed(0)}`).join(', ') + ' KB');
    },
  },
});
