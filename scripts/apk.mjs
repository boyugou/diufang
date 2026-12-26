// Packs the web app into an Android app, with the Android SDK and a JDK and nothing else.
//
//   npm run apk                       builds the web app first, then android/build/diufang-<version>.apk,
//                                     or diufang-<version>-own.apk if the key is not that of the released app
//   node scripts/apk.mjs              the same from the dist/ that is there
//   node scripts/apk.mjs --web <dir>  takes the web app from another folder
//   node scripts/apk.mjs --verify-release <file>  checks an APK without opening the signing key
//   node scripts/apk.mjs --debug      open to chrome://inspect; installs beside the real app, with a key of its own
//
// docs/android.md has the rest, above all how to look after the signing key.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What phones know the app by. It can never change once a version is out: they would take it for another app. */
const APP_ID = 'com.boyugou.diufang';
/** The key of the app that is out, as phones know it: the SHA-256 of its certificate. They take a new version with no other. */
const RELEASED = '7e312de835870f5c77956d81cc978213d588551f4aa8bbaaae8c15b681ed6eb3';
/** Android 7. See docs/android.md for why not less. */
const OLDEST = 24;
const TARGET = 36;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const here = join(root, 'android');
const build = join(here, 'build');
const work = join(build, 'work');
const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const debug = process.argv.includes('--debug');
const web = resolve(option('--web') ?? join(root, 'dist'));

function stop(...lines) {
  console.error(['', ...lines, ''].join('\n  '));
  process.exit(1);
}
// ---- the tools ----

const sdk = [
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  join(homedir(), 'Library/Android/sdk'),
  join(homedir(), 'Android/Sdk'),
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android/Sdk'),
  '/usr/local/lib/android/sdk',
].find((d) => d && existsSync(join(d, 'build-tools')));
if (!sdk) {
  stop(
    'The Android SDK is not on this computer, or not where it is usually kept.',
    'Install Android Studio (https://developer.android.com/studio) and open it once: it fetches the SDK.',
    'If the SDK is somewhere else, set ANDROID_HOME to its folder.',
  );
}
/** A part of the SDK in the version this script was tried with, or if that is missing, the newest one from `least` on. */
function part(folder, tried, least, file) {
  const number = (v) => v.replace(/^\D*/, '').split('.').map(Number);
  const [best] = (existsSync(join(sdk, folder)) ? readdirSync(join(sdk, folder)) : [])
    .filter((v) => number(v)[0] >= least && existsSync(join(sdk, folder, v, file)))
    .sort((a, b) => Number(b === tried) - Number(a === tried) || number(b)[0] - number(a)[0] || (number(b)[1] || 0) - (number(a)[1] || 0));
  if (!best) {
    stop(
      `The Android SDK in ${sdk} has no ${folder} from version ${least} on.`,
      'Add it in Android Studio (Settings, Android SDK), or with the command',
      `  sdkmanager "build-tools;${TARGET}.0.0" "platforms;android-${TARGET}"`,
    );
  }
  return join(sdk, folder, best);
}
const verify = process.argv.includes('--verify-release');
const tools = part('build-tools', `${TARGET}.0.0`, 35, verify ? 'lib/apksigner.jar' : 'lib/d8.jar');
const required = verify ? ['java'] : ['java', 'javac', 'jar', 'keytool'];

const exe = process.platform === 'win32' ? '.exe' : '';
const list = (d) => (existsSync(d) ? readdirSync(d).map((x) => join(d, x)) : []);
const javaIn = (d) => +(existsSync(join(d, 'release')) && /^JAVA_VERSION="(\d+)/m.exec(readFileSync(join(d, 'release'), 'utf8'))?.[1]);
const jdk = [
  process.env.JAVA_HOME,
  ...(process.env.PATH ?? '').split(delimiter).map(dirname),
  ...['/opt/homebrew/opt', '/usr/local/opt'].flatMap(list).filter((d) => /openjdk/.test(d)).map((d) => join(d, 'libexec/openjdk.jdk/Contents/Home')),
  ...list('/Library/Java/JavaVirtualMachines').map((d) => join(d, 'Contents/Home')),
  ...list('/usr/lib/jvm'),
  '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
  ...(verify ? ['/Applications/PyCharm.app/Contents/jbr/Contents/Home'] : []),
  'C:/Program Files/Android/Android Studio/jbr',
].find((d) => d && required.every((x) => existsSync(join(d, 'bin', x + exe))) && javaIn(d) >= 17);
if (!jdk) {
  stop(
    'No Java Development Kit from version 17 on was found.',
    'On a Mac: brew install openjdk@21. On Linux: apt install openjdk-21-jdk-headless. Android Studio also brings one.',
    'If it is somewhere else, set JAVA_HOME to its folder.',
  );
}

function run(tool, args, env = {}) {
  try {
    return execFileSync(tool, args, { env: { ...process.env, JAVA_HOME: jdk, ...env }, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  } catch {
    stop(`${basename(tool)} failed. What it said is above.`);
  }
}
const java = (tool, args, env) => run(join(jdk, 'bin', tool + exe), args, env);

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// Newer versions of Java print warnings about how this tool works inside, unless told that it is fine.
const signer = [...(javaIn(jdk) >= 24 ? ['--enable-native-access=ALL-UNNAMED'] : []), '-jar', join(tools, 'lib/apksigner.jar')];
function fingerprint(file) {
  const certs = java('java', [...signer, 'verify', '--print-certs', file]);
  return /Signer #1 certificate SHA-256 digest: (\w+)/.exec(certs)?.[1];
}
if (verify) {
  const file = option('--verify-release');
  if (!file || fingerprint(file) !== RELEASED) stop('The APK needs the Android release signature.');
  const info = run(join(tools, 'aapt2' + exe), ['dump', 'badging', file]).split('\n')[0];
  if (!info.startsWith(`package: name='${APP_ID}' `) || !info.includes(` versionName='${version}'`)) {
    stop(`Expected ${APP_ID} ${version} in the APK.`);
  }
  process.exit(0);
}

const android = join(part('platforms', `android-${TARGET}`, TARGET, 'android.jar'), 'android.jar');
if (!existsSync(join(web, 'index.html'))) stop(`There is no web app in ${web}.`, 'Run `npm run build` first, or `npm run apk`, which does both.');
/** The oldest Chromium the page is built for. A phone whose WebView is older is told so, instead of being shown nothing. */
const chrome = /['"]chrome(\d+)['"]/.exec(readFileSync(join(root, 'vite.config.ts'), 'utf8'))?.[1];
if (!chrome) stop('build.target in vite.config.ts names no version of Chrome, so the app cannot know which phones are too old.', "It should have an entry like 'chrome86'.");

// ---- the key ----

/** Every version has to be signed with the same key. It is kept outside the repository, and never leaves the owner's machine. */
function key() {
  const file = debug ? join(build, 'debug.p12') : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'diufang', 'android.p12');
  const secret = file.replace(/p12$/, 'password');
  if (existsSync(file)) {
    if (!existsSync(secret)) stop(`The signing key ${file} is there, but not its password.`, `Put it into ${secret}.`);
    return { file, password: readFileSync(secret, 'utf8').trim() };
  }
  const password = randomBytes(24).toString('base64url');
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(secret, password + '\n', { mode: 0o600 });
  const name = ['-alias', 'diufang', '-dname', 'CN=Diufang', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500'];
  java('keytool', ['-genkeypair', '-keystore', file, '-storetype', 'PKCS12', '-storepass:env', 'KEY_PASSWORD', ...name], { KEY_PASSWORD: password });
  chmodSync(file, 0o600);
  if (!debug) {
    console.log(`
  There was no key on this computer, so a new one was made:

    ${file}
    ${secret}

  If you publish what is signed with it, copy both to a safe place now, such as a password manager, and
  never put them into the repository. Phones take an update only if it is signed with the same key. If it
  is lost, everybody has to remove the game, and with it their records, before they can install a new version.
`);
  }
  return { file, password };
}

// ---- the package ----

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const [major, minor, patch] = version.split(/[.-]/).map(Number);
const code = major * 1_000_000 + minor * 1_000 + patch;
const id = debug ? APP_ID + '.debug' : APP_ID;
const at = (...p) => join(work, ...p);

// What only a browser needs stays out: the service worker, the manifest with its icons, the picture for links, and pages beside the game.
const surplus = (f) => /^(icons|preview\.jpg|phone\.webp|sw\.js)$|\.(map|webmanifest)$|(?<!^index)\.html$/.test(f);
cpSync(web, at('assets/web'), { recursive: true, filter: (f) => !surplus(relative(web, f).replaceAll('\\', '/')) });
writeFileSync(at('AndroidManifest.xml'), readFileSync(join(here, 'AndroidManifest.xml'), 'utf8').replaceAll('APP_ID', id));

const aapt = join(tools, 'aapt2' + exe);
run(aapt, ['compile', '--dir', join(here, 'res'), '-o', at('res.zip')]);
mkdirSync(at('res/values'), { recursive: true });
writeFileSync(at('res/values/page.xml'), `<resources><integer name="chrome">${chrome}</integer></resources>`);
run(aapt, ['compile', '--dir', at('res'), '-o', at('page.zip')]);
run(aapt, [
  ...['link', '-o', at('bare.apk'), '-I', android, '--manifest', at('AndroidManifest.xml'), '-A', at('assets')],
  ...['--min-sdk-version', OLDEST, '--target-sdk-version', TARGET, '--version-code', code, '--version-name', version].map(String),
  ...['--java', at('java'), '--custom-package', 'app.diufang', ...(debug ? ['--debug-mode'] : []), at('res.zip'), at('page.zip')],
]);
const files = (d, end) => readdirSync(d, { recursive: true }).filter((f) => f.endsWith(end)).map((f) => join(d, f));
java('javac', ['--release', '17', '-encoding', 'UTF-8', '-Xlint:-options', '-classpath', android, '-d', at('classes'), ...files(join(here, 'java'), '.java'), ...files(at('java'), '.java')]);
mkdirSync(at('dex'));
java('java', ['-cp', join(tools, 'lib/d8.jar'), 'com.android.tools.r8.D8', debug ? '--debug' : '--release', '--min-api', String(OLDEST), '--lib', android, '--output', at('dex'), ...files(at('classes'), '.class')]);
java('jar', ['--update', '--no-manifest', '--file', at('bare.apk'), '-C', at('dex'), 'classes.dex']);
run(join(tools, 'zipalign' + exe), ['-f', '4', at('bare.apk'), at('aligned.apk')]);

const { file, password } = key();
try {
  execFileSync(join(jdk, 'bin', 'keytool' + exe), ['-list', '-keystore', file, '-storepass:env', 'KEY_PASSWORD'], { env: { ...process.env, KEY_PASSWORD: password }, stdio: 'ignore' });
} catch {
  stop(`The signing key ${file} cannot be opened.`, 'Either the password is not the right one, or the file is damaged. Take both from the copy you keep.');
}
java('java', [...signer, 'sign', '--ks', file, '--ks-pass', 'env:KEY_PASSWORD', '--v4-signing-enabled', 'false', '--out', at('signed.apk'), at('aligned.apk')], { KEY_PASSWORD: password });
const print = fingerprint(at('signed.apk'));
// Under a name of its own, an app with another key does not get among the released ones by mistake.
const kind = debug ? '-debug' : print === RELEASED ? '' : '-own';
const apk = join(build, `diufang-${version}${kind}.apk`);
if (kind === '-own') rmSync(join(build, `diufang-${version}.apk`), { force: true });
renameSync(at('signed.apk'), apk);

console.log(`${relative(root, apk)}  ${(statSync(apk).size / 1024 / 1024).toFixed(1)} MB`);
if (kind === '-own') console.log('Not signed with the key of the released app: phones that have that one refuse this one. It is for trying, or for an app of your own.');
console.log(`${id} ${version} (${code}), signed with ${file}, SHA-256 ${print}`);
