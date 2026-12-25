// The languages beside Chinese and English in what is built. Each has a file with its words, and shares two fonts
// with all others in the same script. Nobody gets them before they choose the language, so the builds treat them apart.

/** Whether a built file belongs to one of them. */
export const ofTongue = (file) => /\.json$|\w-(display|sans)-[\w-]{8}\.woff2$/.test(file);

/** What stands beside every translation in src/texts for whoever works on it, and the texts of the systems around the game: it knows these already, or has no use for them. */
const BESIDE = ['zh', 'en', 'was', 'also', 'src/content/phone.ts'];
/** @returns {import('vite').Plugin} */
export const tongues = () => ({
  name: 'tongues',
  apply: 'build',
  generateBundle(_, bundle) {
    for (const x of Object.values(bundle)) {
      if (x.type !== 'asset' || !x.originalFileNames.some((f) => /^src\/texts\/[\w-]+\.json$/.test(f))) continue;
      x.source = JSON.stringify(JSON.parse(String(x.source)), (key, value) => (BESIDE.includes(key) ? undefined : value));
    }
  },
});
