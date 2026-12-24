// Builds the engine to WebAssembly. No post-processing: running binaryen over the
// result saved 13 KB but emitted an import encoding Node 22 could not compile.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = ['build', '--profile', 'wasm', '--lib', '--target', 'wasm32-unknown-unknown', '--manifest-path', join(root, 'engine/Cargo.toml')];
// Left alone, the linker pads the table index of every indirect call to five bytes, which
// browsers older than Chromium 96 refuse to compile.
const env = { ...process.env, RUSTFLAGS: '-C link-arg=--compress-relocations' };
execFileSync('cargo', args, { stdio: 'inherit', env });
const out = join(root, 'src/engine/diufang.wasm');
mkdirSync(dirname(out), { recursive: true });
copyFileSync(join(root, 'engine/target/wasm32-unknown-unknown/wasm/diufang_engine.wasm'), out);
console.log(`src/engine/diufang.wasm  ${(statSync(out).size / 1024).toFixed(0)} KB`);
