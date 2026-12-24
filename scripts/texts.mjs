// `npm run texts`: how many texts there are, and which of them are not written the way they have to be.
import { fileURLToPath } from 'node:url';
import { load } from '../site/load.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const { collect } = await load('/scripts/pairs.ts');
const { entries, wrong } = collect(root);
for (const w of wrong) console.log(w);
console.log(`${entries.length} texts in Chinese and English${wrong.length ? `, ${wrong.length} to be repaired` : ''}`);
process.exitCode = wrong.length ? 1 : 0;
