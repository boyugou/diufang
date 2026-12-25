// Packs the web app into the app for Mac, iPhone, iPad and Apple Vision Pro, with Xcode and nothing else.
//
//   npm run mac                   builds the web app first, then a disk image in apple/build/
//   npm run ios                   the same for iPhone and iPad: an app for the simulator, and with a team one for the App Store
//   npm run mas                   the sandboxed Mac App Store package
//   npm run vision                the volume in the visionOS simulator and, with a team, an IPA
//   node scripts/apple.mjs mac    the same from the dist/ that is there; or ios
//   … --web <dir>                 takes the web app from another folder
//
// Whatever goes to other people is signed, and for the Mac also checked by Apple. What that takes is read from the
// environment (docs/apple.md). Without it, what comes out is for trying on this Mac only, and says so.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { image } from './dmg.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const here = join(root, 'apple');
const build = join(here, 'build');
const work = join(build, 'work');
const system = process.argv[2];
const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const web = resolve(option('--web') ?? join(root, 'dist'));

// ---- the names of the developer account ----

const NAMES = ['APPLE_TEAM_ID', 'DEVELOPER_ID_IDENTITY', 'NOTARY_PROFILE', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_PATH'];
const given = Object.fromEntries(NAMES.map((n) => [n, process.env[n]?.trim()]).filter(([, value]) => value));
/** They are never printed, whatever a tool has to say. */
const veil = (text) => Object.entries(given).reduce((t, [n, value]) => t.replaceAll(value, `$${n}`), text);

function stop(...lines) {
  console.error(['', ...lines, ''].join('\n  '));
  process.exit(1);
}
function run(tool, ...args) {
  try {
    return execFileSync(tool, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 2 ** 28 });
  } catch (e) {
    console.error(veil(`${e.stdout ?? ''}${e.stderr ?? ''}`).trim());
    stop(`${[basename(tool), ...(tool === 'xcrun' ? args.slice(0, 2) : [])].join(' ')} failed. What it said is above.`);
  }
}

const KEY = ['ASC_KEY_PATH', 'ASC_KEY_ID', 'ASC_ISSUER_ID'];
const key = KEY.every((n) => given[n]);
if (!key && KEY.some((n) => given[n])) stop(`Of the key for App Store Connect only a part is set. Missing: ${KEY.filter((n) => !given[n]).join(', ')}.`);
/** how Apple's notary knows who asks */
const login = given.NOTARY_PROFILE ? ['--keychain-profile', given.NOTARY_PROFILE] : key && ['--key', given.ASC_KEY_PATH, '--key-id', given.ASC_KEY_ID, '--issuer', given.ASC_ISSUER_ID];

// ---- what has to be there ----

if (!['mac', 'ios', 'mas', 'vision'].includes(system)) stop('Which one? `npm run vision`, `npm run mac`, `npm run ios` or `npm run mas`.');
if (process.platform !== 'darwin') stop('Apps for Apple’s systems can only be built on a Mac.');
if (!existsSync(join(web, 'index.html'))) stop(`There is no web app in ${web}.`, `Run \`npm run build\` first, or \`npm run ${system}\`, which does both.`);
let xcode = 0;
try {
  xcode = parseInt(/Xcode (\d+)/.exec(execFileSync('xcodebuild', ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[1]);
} catch {}
if (xcode < 26) {
  stop(
    'This needs Xcode 26 or later, which draws the icon for all systems from one picture.',
    'Get it from the App Store, and open it once. If it is there already, tell the system to use it:',
    '  sudo xcode-select -s /Applications/Xcode.app',
  );
}
if (system === 'mac') {
  if (given.DEVELOPER_ID_IDENTITY && !login) stop('DEVELOPER_ID_IDENTITY is set, but nothing to have the app checked with.', 'Set NOTARY_PROFILE too, or ASC_KEY_PATH, ASC_KEY_ID and ASC_ISSUER_ID.');
  if (given.NOTARY_PROFILE && !given.DEVELOPER_ID_IDENTITY) stop('NOTARY_PROFILE is set, but not DEVELOPER_ID_IDENTITY. Apple checks only what is signed.');
}

// ---- the project ----

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// The App Store takes no number twice, so it is the time.
const now = new Date();
const number = [now.getUTCFullYear(), (now.getUTCMonth() + 1) * 100 + now.getUTCDate(), now.getUTCHours() * 100 + now.getUTCMinutes()].join('.');
const team = given.APPLE_TEAM_ID;
const mb = (file) => `${relative(root, file)}  ${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`;

for (const d of [work, join(build, 'web')]) rmSync(d, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
// What only a browser needs stays out: the service worker, the manifest with its icons, the picture for links, and pages beside the game.
const surplus = (f) => /^(icons|preview\.jpg|phone\.webp|sw\.js)$|\.(map|webmanifest)$|(?<!^index)\.html$/.test(f);
cpSync(web, join(build, 'web'), { recursive: true, filter: (f) => !surplus(relative(web, f)) });
writeFileSync(join(build, 'settings.xcconfig'), [`MARKETING_VERSION = ${version}`, `CURRENT_PROJECT_VERSION = ${number}`, ...(team ? [`DEVELOPMENT_TEAM = ${team}`] : []), ''].join('\n'));

const products = join(build, 'xcode/Build/Products');
const make = (action, destination, ...more) =>
  run('xcodebuild', action, '-quiet', '-jobs', '4', '-project', join(here, 'Diufang.xcodeproj'), '-scheme', 'Diufang', '-configuration', 'Release', '-destination', `generic/platform=${destination}`, '-derivedDataPath', join(build, 'xcode'), ...more);

if (system === 'mas' && !team) stop('The Mac App Store needs APPLE_TEAM_ID.');
const spatial = system === 'vision';
await { mac, ios, vision: ios, mas: () => exportStore(true) }[system]();

// ---- Mac ----

function mac() {
  // One that is left over from before could be taken for the new one.
  rmSync(join(build, `diufang-${version}.dmg`), { force: true });
  make('build', 'macOS', 'CODE_SIGNING_ALLOWED=NO');
  const app = join(work, 'Diufang.app');
  run('ditto', join(products, 'Release/Diufang.app'), app);
  // Files keep notes of where they came from, and on some Macs belong to their owner alone. Neither may go along.
  run('xattr', '-cr', app);
  run('chmod', '-R', 'a+rX', app);

  const signed = !!given.DEVELOPER_ID_IDENTITY;
  const sign = (file, ...how) => run('codesign', '--force', '--sign', given.DEVELOPER_ID_IDENTITY ?? '-', ...(signed ? ['--timestamp'] : []), ...how, file);
  sign(app, '--options', 'runtime', '--entitlements', join(here, 'About/Mac.entitlements'));
  run('codesign', '--verify', '--strict', app);
  if (signed) {
    const zip = join(work, 'Diufang.zip');
    run('ditto', '-c', '-k', '--keepParent', app, zip);
    notarize(zip, app);
  }

  const dmg = join(build, `diufang-${version}${signed ? '' : '-unsigned'}.dmg`);
  const draft = join(work, basename(dmg));
  try {
    image({ app, picture: join(here, 'disk.jpg'), to: draft, work });
  } catch (e) {
    stop('The disk image could not be made.', veil(e.stderr || e.message).trim());
  }
  if (signed) {
    sign(draft);
    notarize(draft, draft);
    run('spctl', '--assess', '--type', 'execute', app);
    run('spctl', '--assess', '--type', 'open', '--context', 'context:primary-signature', draft);
  }
  run('hdiutil', 'verify', '-quiet', draft);
  renameSync(draft, dmg);

  console.log(mb(dmg));
  console.log(`${bundle(app, 'Contents/Info.plist')}, for ${run('lipo', '-archs', join(app, 'Contents/MacOS/Diufang')).trim().replace(' ', ' and ')}`);
  console.log(signed ? 'Signed, checked by Apple, and ready for others.' : 'Not signed and not checked by Apple: for trying on this Mac only. Other Macs refuse it, so do not pass it on.');
}

/** Apple looks through what is sent, and what it says is then fastened to `file`, so that a Mac can read it without a network. */
function notarize(sent, file) {
  const { id, status } = JSON.parse(run('xcrun', 'notarytool', 'submit', sent, ...login, '--wait', '--output-format', 'json'));
  if (status !== 'Accepted') {
    console.error(veil(run('xcrun', 'notarytool', 'log', id, ...login)));
    stop(`Apple did not accept ${basename(sent)}: ${status}. The reasons are above.`);
  }
  run('xcrun', 'stapler', 'staple', file);
  run('xcrun', 'stapler', 'validate', file);
}

// ---- iPhone, iPad and Apple Vision Pro ----

function ios() {
  make('build', spatial ? 'visionOS Simulator' : 'iOS Simulator', 'CODE_SIGN_IDENTITY=-');
  const app = join(build, spatial ? 'vision-simulator/Diufang.app' : 'simulator/Diufang.app');
  rmSync(app, { recursive: true, force: true });
  mkdirSync(dirname(app), { recursive: true });
  run('ditto', join(products, spatial ? 'Release-xrsimulator/Diufang.app' : 'Release-iphonesimulator/Diufang.app'), app);
  console.log(`${relative(root, app)}\n${bundle(app, 'Info.plist')}: drag it onto the window of a simulator.`);
  if (!team) return console.log('For a device build it takes a developer account: docs/apple.md.');

  exportStore(false);
}

function exportStore(desktop) {
  const account = ['-allowProvisioningUpdates', ...(key ? ['-authenticationKeyPath', given.ASC_KEY_PATH, '-authenticationKeyID', given.ASC_KEY_ID, '-authenticationKeyIssuerID', given.ASC_ISSUER_ID] : [])];
  const archive = join(build, desktop ? 'Diufang-Mac.xcarchive' : spatial ? 'Diufang-Vision.xcarchive' : 'Diufang.xcarchive');
  const ext = desktop ? 'pkg' : 'ipa';
  const output = join(build, `diufang-${version}${spatial ? '-vision' : ''}.${ext}`);
  const wishes = join(work, 'export.plist');
  for (const old of [archive, output]) rmSync(old, { recursive: true, force: true });
  const options = desktop ? ['CODE_SIGN_ENTITLEMENTS=About/Store.entitlements', 'ENABLE_APP_SANDBOX=YES'] : [];
  make('archive', desktop ? 'macOS' : spatial ? 'visionOS' : 'iOS', '-archivePath', archive, ...options, ...account);
  writeFileSync(wishes, `<?xml version="1.0"?><plist version="1.0"><dict><key>method</key><string>app-store-connect</string><key>teamID</key><string>${team}</string><key>signingStyle</key><string>automatic</string><key>manageAppVersionAndBuildNumber</key><false/></dict></plist>`);
  run('xcodebuild', '-exportArchive', '-archivePath', archive, '-exportPath', work, '-exportOptionsPlist', wishes, ...account);
  renameSync(join(work, `Diufang.${ext}`), output);
  console.log(`${mb(output)}\nSigned for the App Store. docs/apple.md says how to send it there.`);
}

function bundle(app, plist) {
  const read = (k) => run('plutil', '-extract', k, 'raw', '-o', '-', join(app, plist)).trim();
  return `${read('CFBundleIdentifier')} ${read('CFBundleShortVersionString')} (${read('CFBundleVersion')})`;
}
