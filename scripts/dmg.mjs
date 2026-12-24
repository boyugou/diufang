// The disk image a Mac app comes in: a window in our look with the app, the Applications folder, and between
// them how to put the one into the other. Used by scripts/apple.mjs.
//
// How such a window looks is written in a file called .DS_Store, which only the Finder writes. It would have
// to be steered from here, on a Mac with somebody at the screen. So the file is written here, byte by byte.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VOLUME = 'Diufang';
/** in points, like everything about the window */
const WINDOW = { x: 200, y: 140, w: 640, h: 428 };
const ICON = 120;
const PLACES = { 'Diufang.app': [168, 176], Applications: [472, 176] };

const run = (tool, ...args) => execFileSync(tool, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const u16 = (n) => Buffer.from([n >> 8, n]);
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
/** Text the way old Macs kept it: its length first, in a field of a fixed size. */
const field = (text, size) => { const b = Buffer.alloc(size); b[0] = b.write(text, 1); return b; };
const wide = (text) => Buffer.from(text, 'utf16le').swap16();

/** What the Finder finds the picture by: the names, numbers and dates of the file and of the volume it lies on. */
function alias(volume, folder, name) {
  // Macs counted from 1904.
  const born = (path) => u32(Math.floor(statSync(path).birthtimeMs / 1000) + 2082844800);
  const number = (path) => u32(statSync(path).ino);
  const [dir, file] = [join(volume, folder), join(volume, folder, name)];
  const more = [
    [0, Buffer.from(folder)],
    [1, number(dir)],
    [14, Buffer.concat([u16(name.length), wide(name)])],
    [15, Buffer.concat([u16(VOLUME.length), wide(VOLUME)])],
    [18, Buffer.from(`/${folder}/${name}`)],
    [19, Buffer.from(volume)],
  ].map(([tag, data]) => Buffer.concat([u16(tag), u16(data.length), data, Buffer.alloc(data.length % 2)]));
  const body = Buffer.concat([
    u16(2), u16(0), field(VOLUME, 28), born(volume), Buffer.from('H+'), u16(5), number(dir), field(name, 64), number(file), born(file),
    Buffer.alloc(8), u16(0xffff), u16(0xffff), u32(0xd02), Buffer.alloc(12), ...more, u16(0xffff), u16(0),
  ]);
  return Buffer.concat([u32(0), u16(body.length + 6), body]);
}

/** A list of properties in the form the system keeps it in. */
function plist(properties) {
  const KIND = { viewOptionsVersion: 'integer', backgroundType: 'integer' };
  const value = (k, v) =>
    Buffer.isBuffer(v) ? `<data>${v.toString('base64')}</data>` : typeof v === 'string' ? `<string>${v}</string>` : typeof v === 'boolean' ? `<${v}/>` : `<${KIND[k] ?? 'real'}>${v}</${KIND[k] ?? 'real'}>`;
  const xml = Object.entries(properties).map(([k, v]) => `<key>${k}</key>${value(k, v)}`).join('');
  return execFileSync('plutil', ['-convert', 'binary1', '-o', '-', '-'], { input: `<?xml version="1.0"?><plist version="1.0"><dict>${xml}</dict></plist>` });
}

/** A .DS_Store with these entries, [name of the file, kind of entry, content], which have to be in order. */
function store(entries) {
  const PAGE = 4096;
  const leaf = Buffer.concat([
    u32(0), u32(entries.length),
    ...entries.map(([name, kind, data]) => Buffer.concat([u32(name.length), wide(name), Buffer.from(kind), ...(Buffer.isBuffer(data) ? [Buffer.from('blob'), u32(data.length), data] : [Buffer.from('long'), u32(data)])])),
  ]);
  if (leaf.length > PAGE) throw new Error('The entries do not fit into one page of a .DS_Store.');
  // The file is a heap of blocks, whose sizes are powers of two: 32 bytes at 32 say where the entries are, 2 KB at
  // 2 KB which blocks there are, and 4 KB at 4 KB are the entries. An address has the size, as its power, in its last bits.
  const blocks = [2048 | 11, 32 | 5, PAGE | 12];
  const free = Array.from({ length: 32 }, (_, i) => ((i > 5 && i < 11) || (i > 12 && i < 31) ? Buffer.concat([u32(1), u32(2 ** i)]) : u32(0)));
  const file = Buffer.alloc(4 + 2 * PAGE);
  Buffer.concat([u32(1), Buffer.from('Bud1'), u32(2048), u32(2048), u32(2048)]).copy(file);
  Buffer.concat([u32(2), u32(0), u32(entries.length), u32(1), u32(PAGE)]).copy(file, 4 + 32);
  Buffer.concat([u32(blocks.length), u32(0), ...blocks.map(u32), Buffer.alloc((256 - blocks.length) * 4), u32(1), field('DSDB', 5), u32(1), ...free]).copy(file, 4 + 2048);
  leaf.copy(file, 4 + PAGE);
  return file;
}

/** Packs the app into `to`. `picture` is the ground of the window. */
export function image({ app, picture, to, work }) {
  const from = join(work, 'image');
  const draft = join(work, 'draft.dmg');
  const volume = `/Volumes/${VOLUME}`;
  for (const f of [from, draft, to]) rmSync(f, { recursive: true, force: true });
  mkdirSync(join(from, '.background'), { recursive: true });
  run('ditto', app, join(from, 'Diufang.app'));
  symlinkSync('/Applications', join(from, 'Applications'));
  // One file for ordinary and for sharp screens.
  const [plain, sharp] = [WINDOW.w, WINDOW.w * 2].map((w) => {
    const file = join(work, `${w}.tiff`);
    run('sips', '-s', 'format', 'tiff', '--resampleWidth', String(w), picture, '--out', file);
    return file;
  });
  run('tiffutil', '-cathidpicheck', plain, sharp, '-out', join(from, '.background/ground.tiff'));
  copyFileSync(join(app, 'Contents/Resources/AppIcon.icns'), join(from, '.VolumeIcon.icns'));

  run('hdiutil', 'create', '-quiet', '-srcfolder', from, '-volname', VOLUME, '-fs', 'HFS+', '-format', 'UDRW', '-ov', draft);
  // Without -nobrowse, the volume would turn up on the screen of whoever builds.
  const place = /\/Volumes\/[^<]*/.exec(run('hdiutil', 'attach', draft, '-nobrowse', '-noautoopen', '-plist'))[0];
  try {
    if (place !== volume) throw new Error(`There is another disk called ${VOLUME} on this Mac. Eject it, and try again.`);
    const window = { ShowToolbar: false, ShowStatusBar: false, ShowPathbar: false, ShowTabView: false, ShowSidebar: false, ContainerShowSidebar: false, WindowBounds: `{{${WINDOW.x}, ${WINDOW.y}}, {${WINDOW.w}, ${WINDOW.h}}}` };
    const icons = {
      ...{ viewOptionsVersion: 1, arrangeBy: 'none', iconSize: ICON, textSize: 13, labelOnBottom: true, showIconPreview: true, showItemInfo: false },
      ...{ gridOffsetX: 0, gridOffsetY: 0, gridSpacing: 100, backgroundColorRed: 0.804, backgroundColorGreen: 0.682, backgroundColorBlue: 0.518 },
      ...{ backgroundType: 2, backgroundImageAlias: alias(volume, '.background', 'ground.tiff') },
    };
    const at = Object.entries(PLACES).map(([name, [x, y]]) => [name, 'Iloc', Buffer.concat([u32(x), u32(y), u32(0xffffffff), u32(0xffff0000)])]);
    // The disk has an icon of its own, says this mark.
    run('xattr', '-wx', 'com.apple.FinderInfo', '0'.repeat(16) + '04' + '0'.repeat(46), volume);
    writeFileSync(join(volume, '.DS_Store'), store([['.', 'bwsp', plist(window)], ['.', 'icvp', plist(icons)], ['.', 'vSrn', 1], ...at.sort(([a], [b]) => (a < b ? -1 : 1))]));
  } finally {
    run('hdiutil', 'detach', '-quiet', place);
  }
  run('hdiutil', 'convert', '-quiet', draft, '-format', 'ULMO', '-o', to);
}
