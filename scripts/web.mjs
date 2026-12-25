// What the web version needs beyond the game itself: a page that shows the loading screen before
// anything else has arrived, and the service worker of src/sw.ts, which has to know every file.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';
import { ofTongue } from './tongues.mjs';

/** The files of public/ that an open page asks for. The larger icons are only fetched when installing. */
const SMALL = ['manifest.webmanifest', 'icons/favicon.svg', 'icons/favicon-32.png'];
const read = (path) => readFileSync(new URL('../' + path, import.meta.url));

/**
 * @param {string} site address of the published game, empty if there is none
 * @param {() => Record<string, string>} small files beside the page that only some players need, by their names: scripts/early.ts, scripts/manifests.ts
 * @returns {import('vite').Plugin}
 */
export const web = (site, small) => ({
  name: 'web',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      // Neither style nor program may hold up the first picture, so they go to the end of the page.
      const late = [];
      html = html.replace(/\s*<(script type="module"|link rel="stylesheet")[^>]*>(<\/script>)?/g, (tag) => (late.push(tag), ''));
      // The browser learns of them at the top, and also of the rules engine, for which the program would
      // only ask once it runs.
      const wasm = Object.keys(bundle).find((id) => id.endsWith('.wasm'));
      const early = [['rel="preload" as="fetch"', './' + wasm], ...late.map((tag) => [tag.includes('<script') ? 'rel="modulepreload"' : 'rel="preload" as="style"', /(?:src|href)="([^"]+)"/.exec(tag)[1]])];
      html = html.replace('<style>', () => early.map(([kind, url]) => `<link ${kind} crossorigin href="${url}">\n    `).join('') + '<style>');
      // Only where the others have been built as well may the page ask for one of them.
      html = html.replace(/(<link id="manifest" href=")([^"]*)\.webmanifest"/, '$1$2.webmanifest" data-own="$2.*.webmanifest"');
      // Whoever makes the preview of a link wants to have the whole address of the picture.
      if (site) html = html.replace(/(property="og:image" content=")[^"]*/, `$1${site}preview.jpg`).replace(/\s*<meta property="og:image"/, `\n    <meta property="og:url" content="${site}" />$&`);
      return html.replace(/\s*<\/body>/, () => `${late.join('')}\n  </body>`);
    },
  },
  async generateBundle(_, bundle) {
    // The page comes last: if the files it needs have gone from the server, it is not kept without them.
    const built = Object.keys(bundle).filter((id) => id.startsWith('assets/')).sort();
    const files = [...SMALL, ...built.filter((f) => !ofTongue(f)), './'];
    const own = Object.entries(small());
    const later = [...built.filter(ofTongue), ...own.map(([fileName]) => fileName)];
    const { code } = await transformWithEsbuild(String(read('src/sw.ts')), 'sw.ts', { minify: true, target: 'chrome86', format: 'esm', sourcemap: false });
    const hash = createHash('sha256').update(bundle['index.html'].source).update(files.join()).update(later.join()).update(code);
    for (const f of SMALL) hash.update(read('public/' + f));
    for (const [fileName, source] of own) {
      hash.update(source);
      this.emitFile({ type: 'asset', fileName, source });
    }
    const version = hash.digest('hex').slice(0, 10);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION=${JSON.stringify(version)},FILES=${JSON.stringify(files)},LATER=${JSON.stringify(later)};${code.replace(/export\s*\{\s*\};?/, '')}` });
  },
});
