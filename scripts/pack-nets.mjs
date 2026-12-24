// Packs the trained networks in models/ into src/nets/, where the app picks them up.
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync('cargo', ['build', '--release', '--bin', 'lab', '--manifest-path', join(root, 'engine/Cargo.toml')], { stdio: 'inherit' });
mkdirSync(join(root, 'src/nets'), { recursive: true });
let total = 0;
for (const f of readdirSync(join(root, 'models')).filter((f) => f.endsWith('.bin'))) {
  const file = join(root, 'models', f);
  const packed = execFileSync(join(root, 'engine/target/release/lab'), ['pack', f.slice(0, -4), file], { maxBuffer: 1 << 26 });
  const gz = gzipSync(packed, { level: 9 });
  writeFileSync(join(root, 'src/nets', f + '.gz'), gz);
  total += gz.length;
  console.log(`${f.padEnd(16)} ${(statSync(file).size / 1024).toFixed(0)} KB -> ${(gz.length / 1024).toFixed(0)} KB`);
}
console.log(`${(total / 1024).toFixed(0)} KB in all`);
