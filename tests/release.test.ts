import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const script = fileURLToPath(new URL('../scripts/release.mjs', import.meta.url));
const files = ['dist/diufang.html', 'android/build/diufang-1.2.3.apk', 'apple/build/diufang-1.2.3.dmg'];

it.each(files)('blocks a release without %s before staging any files', (missing) => {
  const root = mkdtempSync(join(tmpdir(), 'diufang-release-'));
  try {
    const write = (file: string, data: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), data);
    };
    write('package.json', JSON.stringify({ version: '1.2.3' }));
    mkdirSync(join(root, 'scripts'));
    copyFileSync(script, join(root, 'scripts/release.mjs'));
    for (const file of files) if (file !== missing) write(file, 'present');
    write('apple/build/diufang-1.2.3-unsigned.dmg', 'local build');
    write('android/build/diufang-1.2.3-own.apk', 'local build');
    write('apple/build/diufang-1.2.2.dmg', 'old version');
    for (const args of [[], ['--github'], ['--publish']]) {
      const result = spawnSync(process.execPath, ['scripts/release.mjs', ...args], { cwd: root, encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Missing or empty: ' + missing);
      expect(existsSync(join(root, 'release'))).toBe(false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
