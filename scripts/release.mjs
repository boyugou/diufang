// Everything a person needs to play, in one folder: npm run release writes release/.
//
// The Android app goes in if `npm run apk` has made one; without it the folder is still
// complete for computers. The Mac app goes in if `npm run mac` has made one that is signed and that Apple has
// checked. With --github the names are in plain letters, because GitHub lets files have no others, and the notes
// of the release are what CHANGELOG.md says about it, then the instructions.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version, homepage: site } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const apk = join(root, `android/build/diufang-${version}.apk`);
const phone = existsSync(apk);
const dmg = join(root, `apple/build/diufang-${version}.dmg`);
const mac = existsSync(dmg);
/** Whether any Mac opens it once it was downloaded: it is signed, Apple has checked it, and the proof of that is in the file. */
const opens = (file) =>
  [
    ['spctl', '--assess', '--type', 'open', '--context', 'context:primary-signature', file],
    ['xcrun', 'stapler', 'validate', file],
  ].every(([tool, ...args]) => spawnSync(tool, args).status === 0);
if (mac && !opens(dmg)) {
  console.error(`apple/build/diufang-${version}.dmg is not signed, or not checked by Apple, so other Macs refuse it.\nMake it again as docs/apple.md says, or delete it to publish without an app for the Mac.`);
  process.exit(1);
}
const github = process.argv.includes('--github');
const name = github ? 'diufang' : '丢方';

const zh = `丢方
关中地头棋：两个人轮着在地上丢子，四颗子围住一格就叫方，成一方，掐对方一颗子。

【电脑】
双击“${name}.html”，在浏览器里打开就能下，不用装啥，也不用联网。
打不开，或者说浏览器太旧：在文件上点右键，选“打开方式”，再选 Edge、Chrome、Safari 或者 Firefox。

${mac ? `【苹果电脑】
还能装个应用，有自己的窗口：双击“${name}.dmg”，把“丢方”拖到右边的文件夹里，就装好了。往后到“应用程序”里打开它。
头一回打开，电脑会问是不是真要打开网上下来的东西，点“打开”就行，苹果已经查过它了。
先头在浏览器里下过的棋，拿“设置”里的“搬家”带过来。要 macOS 12 以上；再老的，还是用上头那个“${name}.html”。

` : ''}【安卓手机、平板】
${phone ? `把“${name}.apk”传到手机上，点开它，照着提示装上。
手机会问让不让装这个来源的应用，答应就行。除了跟人联机，它不连网，也不看你手机里的东西。
微信传过来的，名字后头可能多了“.1”，改掉再点。
不想装的，` : ''}把“${name}.html”传到手机上${phone ? '也行' : ''}：点开它，选浏览器打开，别选“HTML 查看程序”。下回还点这一个，下过的棋才在。

【苹果手机、平板】
${site ? `用 Safari 打开 ${site}\n先别急着下，先把它放到主屏幕上：挨个点“…”“共享”“查看更多”“添加到主屏幕”，哪个没有就跳过去。“共享”也许只是个图：方框里一个朝上的箭头。往后都从主屏幕上打开。头一回打开要连着网，再往后没有网也能下。\n光在 Safari 里下，隔得久了没来，棋就叫它清掉了。已经在那搭下过的，到“设置”里点“放到主屏幕上”，照着做，棋都跟着过去。` : '这个文件在苹果手机上打不开，拿电脑下吧。'}

头一回下，先点“学棋”，几分钟就会。
有三十种文字，在首页右上角换。
从五道线的小盘到十五道线的大盘都有：点“规矩”，挑你们那搭的那一套。哪一套都不对，点“改一改”，自己定。
下过的棋都记在这台机器上。换个浏览器，或者换台机器，到“设置”里点“搬家”，就能都带过去。
${site ? '那个网址在微信里点开也能下，可微信一退出账号，下过的棋就没了。想长久下，用浏览器打开。\n' : ''}这是大家的东西，随便传，不收钱。
`;

const en = `Diufang
A board game from the fields of Guanzhong. Two players take turns to put stones on the ground.
Four stones around one box make a square, and a square lets you take one of the other side’s stones.

COMPUTER
Double-click “${name}.html”. It opens in your browser and is ready to play: nothing to install, no connection needed.
If it does not open, or says the browser is too old: right-click the file, choose “Open with”, then Edge, Chrome, Safari or Firefox.

${mac ? `MAC
There is also an app with a window of its own: double-click “${name}.dmg” and drag Diufang to the folder on the right. From then on it is in your Applications folder.
The first time, your Mac asks whether you really want to open something from the internet. Say “Open”: Apple has checked it.
To bring in the games you have played in the browser, choose “Move to another device” in its settings. The app needs macOS 12 or later; on an older Mac use “${name}.html”, as above.

` : ''}ANDROID PHONE OR TABLET
${phone ? `Send “${name}.apk” to your phone, tap it and follow the steps.
The phone will ask whether apps from this source may be installed; say yes. The game goes online only when you play somebody on another device, and it does not look at anything on your phone.
If it came through WeChat, its name may end in “.1”. Remove that first.
If you would rather not install anything, send` : 'Send'} “${name}.html” to your phone${phone ? ' instead' : ''}. Tap it and open it with a browser, not with “HTML Viewer”. Open it from the same place next time, and your games will still be there.

IPHONE OR IPAD
${site ? `Open ${site} in Safari.\nBefore you play, put it on your home screen: tap “…”, “Share”, “View More” and “Add to Home Screen” in turn, and skip what is not there. Share may be just a box with an arrow pointing up. From then on, open it there. The first time takes a connection; after that it plays without one.\nSafari itself erases your games when you have been away for a while. If you have played there already, go to Settings, choose “To the home screen” and follow the steps: your games come along.` : 'This file does not open on an iPhone. Use a computer.'}

The game starts in Chinese. Tap “English” at the top right, or the sign beside it for twenty-eight more languages.
New to the game? Start with “Learn”; it takes a few minutes.
There are boards from five lines to fifteen: open “Rules” and choose the way you know. If none is quite right, tap “Make it your own”.
Your games are kept on this device. To take them to another browser or device, go to Settings and choose “Move to another device”.
${site ? 'That address also opens in WeChat, but your games there are gone once you log out of WeChat. To keep them, open it in a browser.\n' : ''}Free for everybody. Pass it on.
`;

const to = join(root, 'release');
rmSync(to, { recursive: true, force: true });
mkdirSync(to);
copyFileSync(join(root, 'dist/diufang.html'), join(to, `${name}.html`));
if (phone) copyFileSync(apk, join(to, `${name}.apk`));
if (mac) copyFileSync(dmg, join(to, `${name}.dmg`));
const text = `${zh}\n\n${en}`;
if (github) {
  const news = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/^## /m).find((s) => s.startsWith(version + '\n'));
  if (!news) {
    console.error(`CHANGELOG.md says nothing about ${version}.`);
    process.exit(1);
  }
  writeFileSync(join(to, 'notes.md'), `${news.slice(version.length).trim()}\n\n---\n\n${text}`);
}
// The Notepad of older Windows versions needs the mark in front and both line ends.
else writeFileSync(join(to, '怎么玩.txt'), '\ufeff' + text.replaceAll('\n', '\r\n'));

// A text that a language does not have is shown in English, so nothing breaks, but whoever publishes should know. A language without a file is not offered, and no news.
const texts = spawnSync(process.execPath, [join(root, 'scripts/texts.mjs')], { encoding: 'utf8' }).stdout ?? '';
const unfinished = texts.split('\n').filter((line) => /, \d+ (missing|wrong)|fonts lack/.test(line));

console.log('release/');
for (const f of readdirSync(to)) console.log(`  ${f}  ${(statSync(join(to, f)).size / 1024 / 1024).toFixed(2)} MB`);
const edited = Math.max(...readdirSync(join(root, 'src'), { recursive: true }).map((f) => statSync(join(root, 'src', f)).mtimeMs));
if (!phone) console.log('No Android app for this version yet: npm run apk makes it.');
else if (statSync(apk).mtimeMs < edited) console.log('The Android app is older than the source: npm run apk makes a new one.');
if (!mac) console.log('No Mac app: it takes a developer account, see docs/apple.md.');
else if (statSync(dmg).mtimeMs < edited) console.log('The Mac app is older than the source: npm run mac makes a new one.');
if (unfinished.length) console.log(`Not everything is translated: npm run texts says more.\n  ${unfinished.join('\n  ')}`);
