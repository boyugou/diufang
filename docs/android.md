# 安卓版

[English below](#in-english)

先说怎么装到手机上。后头是怎么自己打包、怎么保管签名钥匙，写给改代码、发新版的人。

## 装到手机上

1. 用手机下载 [diufang.apk](https://github.com/boyugou/diufang/releases/latest/download/diufang.apk)，或者叫朋友传给你。7 MB 上下。
2. 点开它。手机会拦一下，问你让不让装，答应就行。为啥要问，看下一节。
3. 点“安装”，再点“打开”。往后没有网也能下。

### 手机会问啥

丢方不在应用商店里，手机没处查它是谁做的，只好问你。商店外头的应用，它都这么问。文件是从上头那个链接来的，或者是信得过的人给的，就答应。

- **不许装“未知应用”**：头一回多半会碰上。拦的是你用来打开文件的那个应用，比如浏览器、文件管理、微信。点“设置”，把“允许”打开，退回来接着装。装好再关上也行。
- **说来历不明的应用可能损害手机和数据**：这话它对谁都说，点“继续”。
- **谷歌的 Play 保护机制**：手机上有谷歌商店才有。没见过的应用，它可能要先扫一遍，让它扫，扫完接着装。
- **小米、华为、荣耀、OPPO、vivo**：安卓问完，厂家还要再查一道，说“未经检测”“有风险”。认准名字是“丢方”，找“继续安装”，有时候字很小。
- **华为的“纯净模式”**：专拦商店外头的应用。到“设置 → 系统和更新 → 纯净模式”里关掉，装好再打开。
- **鸿蒙 5 往后的华为手机**：已经不是安卓，装不上。用浏览器打开[网页版](https://boyugou.github.io/diufang/play/)，一样下。

各家手机的字眼不一样，这里说的是大意。后四条是从厂家的说明和别人的经验里看来的，我们没有那些手机，没亲手试过。

丢方自己只在你点“扫请帖”“扫回帖”的时候问一句能不能用相机，好扫朋友屏上的码。不答应也能下，把朋友发来的文字粘进去就行。

### 名字成了“diufang.apk.1”

微信会在文件名后头添个“.1”，手机就认不出它是应用了。先把它存到手机里，到文件管理里改名，删掉“.1”，再点开。

### 换新版，删应用

- 有了新版，照样下载、点开、安装，盖在旧的上头就行，下过的棋和设置都在。不要先删旧的。
- 棋谱只存在这部手机上。**删了应用，棋谱也就没了。** 舍不得的，先到“设置”里点“搬家”，再点“带走”，存下，或者发给自己。
- 换了新手机，棋谱不会自己跟来：它不进云备份，谷歌的搬家工具也不搬商店外头的应用。在旧手机上到“设置”里点“搬家”，再点“带走”，把那份存档弄到新手机上，在那边点“搬来”。先头在网页版、电脑版里下过的，也是这么个搬法。

### 打开以后，说“先更新一样东西”

丢方的画面靠手机里的 Android System WebView 来画，有的手机上是 Chrome。它太旧就画不了。照屏上说的，到应用商店里更新它，再打开丢方。

## 自己打包

先装两样东西：

1. [Node](https://nodejs.org)，22 以上。
2. [Android Studio](https://developer.android.com/studio)。装好打开一次，等它把 Android SDK 下载完，就能关了，往后用不着打开。要用的 Java 它也带着。

然后在丢方的文件夹里：

```bash
npm install
npm run apk
```

做好的应用在 `android/build/diufang-<版本>.apk`，传到手机上点开就能装。活都是 `scripts/apk.mjs` 干的：它自己找 SDK 和 Java，缺了啥会说，不用 Gradle。

不想装 Android Studio 的，有 JDK 17 以上，再跑一句 `sdkmanager "build-tools;36.0.0" "platforms;android-36"` 就够。

改外壳的时候用 `npm run apk -- --debug`。做出来的是另一个应用，跟正式的并排装着，互不相干，能在电脑的 Chrome 里打开 `chrome://inspect` 看它。

## 签名钥匙

安卓只认同一把钥匙签出来的新版。头一次跑 `npm run apk`，会在仓库外头生成一把，往后每次都用它：

```text
~/.config/diufang/android.p12        钥匙
~/.config/diufang/android.password   打开钥匙的密码
```

**发布之前，先把这两个文件抄一份到别处**，比如存进密码管理器，再放一份在 U 盘上。换了电脑，把它们放回同一个地方就能接着用。

- **丢了**，谁也找不回来。新做一把，签出来的新版手机不收：玩家得先删掉旧的，棋谱也跟着没了。
- **漏出去了**，别人做的假货，手机会当成新版收下。所以不要放进仓库，也不要发给人。

每次打完包，最后一行印着钥匙的指纹（SHA-256）。指纹一样，就是同一把。正式版的指纹写在 `scripts/apk.mjs` 开头的 `RELEASED`：拿别的钥匙签出来的，文件叫 `diufang-<版本>-own.apk`，`npm run release` 不收它。拿这份代码做你自己的应用，还得另起一个 ID，见下头。

### 发新版

钥匙不离开你的电脑，要发布的文件也就在这台电脑上打。先把 `package.json` 里的 `version` 往上加，再跑：

```bash
npm run apk
npm run release -- --github
gh release create v<版本> release/diufang.html release/diufang.apk --title "丢方 Diufang <版本>" --notes-file release/notes.md
```

发布前要查啥、发布后还要做啥，[development.md](development.md#releasing) 里有全部步骤（英文）。

## 应用的 ID

手机认应用不看名字，只看 ID。丢方的是 `com.boyugou.diufang`，写在 `scripts/apk.mjs` 开头的 `APP_ID`。**第一版发出去以后，永远不能改。** 改了，手机会当成另一个应用，跟旧的并排装着：棋谱留在旧的里头，旧的也再收不到新版。

`android/java/Site.java` 里的网址 `https://appassets.androidplatform.net/` 也不能改。它只在应用里头有用，棋谱和设置都记在它名下。

## 谷歌要开发者登记

谷歌说，从 2027 年起，带谷歌服务的手机只能直接装登记过的开发者做的应用。没登记的，玩家得先在开发者选项里打开一个开关，再等一天才能装。登记就是把上头的 ID 和签名钥匙记到你名下。最多装 50 部手机的那种不收钱，不限数目的收 25 美元，还要验身份。这些是 2026 年 12 月从[谷歌的说明](https://developer.android.com/developer-verification)里看来的，发布前最好再看一眼。

## 哪些手机能用，试过哪些

- 安卓 7.0 以上，显卡能用 OpenGL ES 3.0。再老的装不上：把外头的链接交给浏览器，用的是安卓 7 才有的办法。
- WebView 要 86 版以上。这个数跟着 `vite.config.ts` 里的 `chrome86` 走。

下面都是在电脑的模拟器里试的。**真手机一部也没试过。**

| 安卓 | WebView | 屏幕 | 试到什么程度 |
|---|---|---|---|
| 16 | 133 | 1080×2400 | 模拟手指下完一整盘；返回、横屏、存图、分享；扫码、选照片；跟电脑上的浏览器隔空对下；被系统关掉再打开；新版盖旧版 |
| 13 | 109 | 1080×2340，带挖孔 | 模拟手指下完一整盘；返回、横屏、存图、分享；扫码、选照片；分屏、大号字、没有网；放到后台、被系统关掉再打开；新版盖旧版，下到半截的棋接着下，断着网也能换地方、换棋子、换文字 |
| 12 | 91 | 1080×2400 | 模拟手指下完一整盘；扫码、选照片；跟电脑上的浏览器隔空对下；被系统关掉再打开 |
| 11 | 91 | 720×1600 | 各页看过，返回和存图试过，没有下完一盘 |
| 7.0 | 53 | 720×1600 | 这个 WebView 太旧，只看到“先更新一样东西” |

没试过的：安卓 8、9、10、14、15，各家厂商改过的系统，平板和折叠屏。

## In English

First how to install the game on a phone. After that, for those who change the code or publish versions: how to build the app, and how to look after its signing key.

### Install it on a phone

1. Download [diufang.apk](https://github.com/boyugou/diufang/releases/latest/download/diufang.apk) with your phone, or let a friend send it to you. It is about 7 MB.
2. Tap it. The phone stops you and asks whether it may be installed. Say yes; the next section tells you why it asks.
3. Tap “Install”, then “Open”. From then on it works without a connection. It starts in Chinese; “English” is at the top right, and twenty-eight more languages behind the sign beside it.

#### What the phone asks

The game is not in an app store, so your phone has nowhere to look up who made it, and asks you instead. It does so for every app from outside the store. If the file comes from the link above, or from somebody you trust, say yes.

- **No “unknown apps” allowed**: you will probably see this the first time. It is about the app you opened the file with, such as the browser, the file manager or WeChat. Tap “Settings”, switch on “Allow”, and go back. You can switch it off again afterwards.
- **Unknown apps may harm your phone and data**: it says so about all of them. Tap “Continue”.
- **Google Play Protect**: on phones with the Play Store. It may want to scan an app it has not seen before. Let it, then go on.
- **Xiaomi, Huawei, Honor, OPPO, vivo**: after Android, the maker checks once more and calls the app “not tested” or “risky”. Make sure the name is 丢方 or Diufang and look for “Install anyway” (继续安装); it can be in small print.
- **“Pure mode” on Huawei phones**: made to stop apps from outside the store. Switch it off under Settings → System & updates → Pure mode, and on again after installing.
- **Huawei phones with HarmonyOS 5 or later**: these are no longer Android, and the app cannot be installed. Open the [web version](https://boyugou.github.io/diufang/play/) in the browser; it is the same game.

Every phone words this differently. The last four come from the makers’ own pages and from what others report; we do not have those phones and have not tried it.

The game itself asks for one thing, and only when you tap “Scan the invitation” or “Scan the reply”: the camera, to read the code on your friend’s screen. You can say no and paste the text your friend sends instead.

#### The name ends in “.apk.1”

WeChat adds the “.1”, and then the phone no longer knows that this is an app. Save the file to the phone, rename it in the file manager so that the “.1” is gone, and tap it.

#### New versions, and removing the app

- For a new version do the same again: download, tap, install. It goes on top of the old one, and your games and settings stay. Do not remove the old one first.
- Your games are kept on this phone only. **If you remove the app, they are gone.** To keep them, go to Settings, tap “Move to another device”, then “Take along”, and save them or send them to yourself.
- Your games do not follow you to a new phone by themselves. They are in no cloud backup, and Google’s tool for moving to a new phone leaves out apps from outside its store. On the old phone go to Settings, tap “Move to another device”, then “Take along”. Get what it packs to the new phone and tap “Bring in” there. The same goes for games you have played on the web or on a computer.

#### It says “One thing to update first”

The picture is drawn by a part of your phone called Android System WebView, on some phones by Chrome. If that is too old, the game cannot start. Update it in your app store, as the message says, and open the game again.

### Build it yourself

Two things have to be there:

1. [Node](https://nodejs.org), version 22 or later.
2. [Android Studio](https://developer.android.com/studio). Open it once and let it download the Android SDK. You will not need to open it again. It also brings the Java that is needed.

Then, in the folder of the game:

```bash
npm install
npm run apk
```

The app is `android/build/diufang-<version>.apk`. Send it to a phone and tap it. `scripts/apk.mjs` does the work: it finds the SDK and Java by itself, says what is missing, and needs no Gradle.

Without Android Studio, a JDK from version 17 on and `sdkmanager "build-tools;36.0.0" "platforms;android-36"` are enough.

While working on the shell, use `npm run apk -- --debug`. That makes a separate app, which sits beside the real one without touching it and can be opened from Chrome on a computer at `chrome://inspect`.

### The signing key

Android takes a new version only if it is signed with the same key as the old one. The first `npm run apk` makes a key outside the repository, and every later one uses it:

```text
~/.config/diufang/android.p12        the key
~/.config/diufang/android.password   the password that opens it
```

**Copy both files to another place before you publish anything**, for example into a password manager and onto a USB stick. On a new computer, put them back in the same place.

- **If the key is lost**, nobody can bring it back. Phones refuse a version signed with a new one: every player has to remove the old app first, and their games go with it.
- **If the key gets out**, others can make a fake that phones accept as a new version. So never put it into the repository, and never send it to anybody.

The last line that `npm run apk` prints has the fingerprint of the key (SHA-256). The same fingerprint means the same key. That of the released app is in `RELEASED` at the top of `scripts/apk.mjs`. With any other key the file is called `diufang-<version>-own.apk`, and `npm run release` does not take it. An app of your own made from this code needs another id as well, see below.

#### Publish a new version

The key never leaves your computer, so the files for downloading are made there too. Raise `version` in `package.json`, then:

```bash
npm run apk
npm run release -- --github
gh release create v<version> release/diufang.html release/diufang.apk --title "丢方 Diufang <version>" --notes-file release/notes.md
```

[development.md](development.md#releasing) has the whole list, with the checks before and the website after.

### The application id

A phone knows an app by its id, not by its name. Ours is `com.boyugou.diufang`, in `APP_ID` at the top of `scripts/apk.mjs`. **It can never change after the first release.** With another id, phones would take the game for a different app and install it beside the old one: the games would stay in the old one, and that one would never get a new version again.

The address `https://appassets.androidplatform.net/` in `android/java/Site.java` must not change either. It exists only inside the app, and games and settings are stored under it.

### Google wants developers to register

Google says that from 2027 on, phones with Google services will directly install only apps from registered developers. For all others the player has to turn on a switch in the developer options and wait for a day. Registering puts the id above and the signing key under your name. It is free for up to 50 phones; without a limit it costs 25 US dollars and a proof of identity. This is what [Google’s pages](https://developer.android.com/developer-verification) said in December 2026; look again before you publish.

### Which phones, and what was tried

- Android 7.0 or later, with a graphics chip that knows OpenGL ES 3.0. Older versions cannot install it, because the app hands outside links to the browser in a way that came with Android 7.
- WebView 86 or later. The number comes from `chrome86` in `vite.config.ts`.

All of this was tried in emulators on a computer. **It has never been on a real phone.**

| Android | WebView | Screen | What was tried |
|---|---|---|---|
| 16 | 133 | 1080×2400 | a whole game by simulated touch; back, lying on its side, saving a picture, sharing; scanning a code, choosing a photo; a game against a browser on a computer; closed by the system and opened again; a new version over the old one |
| 13 | 109 | 1080×2340, with a camera hole | a whole game by simulated touch; back, lying on its side, saving a picture, sharing; scanning a code, choosing a photo; split screen, large text, no connection; in the background, closed by the system and opened again; a new version over the old one with a game half played, and then other places, pieces and languages without a connection |
| 12 | 91 | 1080×2400 | a whole game by simulated touch; scanning a code, choosing a photo; a game against a browser on a computer; closed by the system and opened again |
| 11 | 91 | 720×1600 | all kinds of pages, back and saving a picture; no whole game |
| 7.0 | 53 | 720×1600 | this WebView is too old, so only “One thing to update first” |

Never tried: Android 8, 9, 10, 14 and 15, the changed systems of the phone makers, tablets and folding phones.
