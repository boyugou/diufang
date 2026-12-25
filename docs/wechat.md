# 微信里的丢方

[English below](#in-english)

先说在微信里咋下、咋发给人。后头写给改代码、发新版的人：哪些事在微信里做不成，为啥没有小程序，以后想做小游戏先要弄清啥。

**这一页说的，都没在真的微信里试过。** 是在电脑上照着微信的样子试的，细账在末尾。标着“二手”的，是从别人的博客、帖子里看来的，微信自己没这么说。官方的网页都是 2026 年 12 月 24 日看的。

## 在微信里下

点开朋友发来的链接，或者拿微信的“扫一扫”扫他屏上的码，就能下，不用装东西。

- **微信拦住，说“非微信官方网页”**：外头的网页，它不认得就要问一句。网址要是没错，点“继续访问”。（二手）
- **转半天打不开**：网页放在 GitHub 上，大陆有时通，有时不通。换个网再试。还不行，就叫朋友[传文件](#网页打不开就传文件)。

### 发给别人

- **一盘棋**：在“棋谱”里点“给人”，再点“拷个链接”，回聊天里粘上。
- **拓片**：长按图，存下或者发给人。
- **正看着的这一页**：点右上角的“···”，发给朋友。安卓手机上，翻到哪盘棋、哪道残局，他打开应该就是哪个。苹果手机上，发出去的是你头一个打开的那一页（二手，[有人报给过腾讯](https://github.com/Tencent/weui/issues/125)），所以要发棋，还是用“拷个链接”。

### 跟人对下

- **在跟前**：两部手机连同一个 Wi-Fi。你点“开局”“远处的人”，叫他拿微信扫你屏上的码。他那边会出来一张回帖，你点“收回帖”，扫一下，就开局。
- **在别处**：微信里下不成。一退回聊天，微信就把网页关了，等不着他的回帖。照页面上说的，点右上角的“···”，在浏览器里打开，到那边再请、再应。

### 下过的棋在哪

只在微信里头。**苹果手机上，微信一退出账号，棋谱、战绩、设置就全没了**，[微信自己这么写着](https://developers.weixin.qq.com/doc/service/guide/h5/adapt_ios.html)。安卓上没寻见写，照没了算。想长久下，用手机自己的浏览器打开，或者装[安卓版](android.md)。先头在微信里下过的，到“设置”里点“搬家”，拷成文字，再到那边粘上。

## 网页打不开，就传文件

| 他用的是 | 传啥 | 收到以后 |
|---|---|---|
| 安卓手机、平板 | `diufang.apk` | 微信会在名字后头添个“.1”，改掉再点。见[安卓版](android.md) |
| 电脑 | `diufang.html` | 存下来，双击 |
| 苹果手机、平板 | 不用传 | 点开文件只给看个样子，程序不跑。用 Safari 打开[网页版](https://boyugou.github.io/diufang/play/) |

安卓手机上，`diufang.html` 也能下，可是要会挑：点开它，找“用其他应用打开”，选浏览器。安卓 16 的模拟器里试过，从别的应用点开、选了浏览器，就能下；选了系统自带的 HTML 查看器，程序不跑，屏上会说咋办。微信里有没有这个按钮，是二手的，说的还是别样的文件，`.html` 没寻见谁写过。能装安卓版的，还是传安卓版省事。

## 在微信里做不成的事

代码在 `src/wechat.ts`，别处问它就行。规矩只有一条：在微信里按了没反应的，就不摆出来。

| 事 | 丢方咋办 | 谁说的 |
|---|---|---|
| 存文件、装到桌面 | 不摆这些按钮。拓片是一张能长按的图，棋谱能拷成文字 | 二手，[比如这一篇](https://developer.aliyun.com/article/906395) |
| 网页叫出分享的单子 | 不摆“发给朋友”，用“拷个链接” | 安卓的 WebView 没有，见 [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)。苹果上说不准，照没有算 |
| 网页直接拷字 | 只用老办法。连老办法都不让，就把字选好，叫人自己拷 | 二手 |
| 卡片上的说明和图 | 只管得了题目和网址。要自己配图，得有认证过的公众号、备过案的域名，还要一台签名的服务器 | [官方](https://developers.weixin.qq.com/doc/service/guide/h5/jssdk.html) |
| 离开一会儿，网页还开着 | 隔空对下只管在跟前的。在别处的，请人到浏览器里去 | 没寻见官方说法，平日用微信就是这样 |
| 相机 | 扫码用得上。没有相机，就叫人拍下来，再点“选照片” | 腾讯云说的：苹果要 [iOS 14.3 以上](https://web.sdk.qcloud.com/trtc/webrtc/doc/zh-cn/tutorial-05-info-browser.html)；安卓上新装的微信，[连过 Wi-Fi 才有](https://web.sdk.qcloud.com/trtc/webrtc/doc/zh-cn/tutorial-06-info-faq.html) |
| 没有网也能下 | 在微信里不提这话 | 苹果的应用里没有这一样，安卓上不清楚 |
| 震动 | 苹果上没有，不摆。安卓上开关留着，多半震得了 | 照 [Chromium 的源码](https://github.com/chromium/chromium/blob/main/services/device/vibration/android/java/src/org/chromium/device/vibration/VibrationManagerAndroid.java)，外头的应用能叫手机震，里头的网页就能，手机静音的时候不震 |

微信能把字调大，最多两倍（二手）。看字的页面跟着放大，最多 1.3 倍；棋盘和开头那一页排得满，不跟。

## 为啥没有小程序

两条路都看过了。

**套个壳，里头放网页：谁也发不了。** 小程序里放网页要用 `web-view`，“个人类型的小程序暂不支持使用”（[文档](https://developers.weixin.qq.com/miniprogram/dev/component/web-view.html)），网页的域名还得[备过案](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/domain.html)。有公司也不行：[运营规范](https://developers.weixin.qq.com/minigame/product/)说，游戏要按小游戏来发（3.1），不许拿内嵌的网页绕开规矩（2.8）；普通小程序的[类目表](https://developers.weixin.qq.com/miniprogram/product/material/)里，也没有给人下棋的一类。

**做成小游戏：能做，可没有做。** 小游戏里没有网页，界面得从头再做一套。微信的开发者工具要账号才能用，我们没有，做出来的东西交到你手上以前，一回都没在真的微信里跑过。没试过的，不如没有。

## 如果以后要做小游戏

先弄清，再动手：

1. **账号。** 个人能注册：满 18 岁，大陆的身份，微信实过名（[腾讯客服](https://kf.qq.com/faq/170109iQBJ3Q170109JbQfiu.html)）。注册时要在“小游戏”和“其他”里头选，选了就不能改。
2. **类目。** 个人“暂不支持选择文化互动、角色类和牌类”（[文档](https://developers.weixin.qq.com/minigame/introduction/guide/type.html)）。棋类让不让个人选，没寻见官方写在哪搭，早年有过不收个人棋牌的说法（二手）。**先注册一个，到后台看有没有这一项。没有，后头的都不用做。**
3. **备案。** [平台看一两个工作日，主管部门看 10 到 20 个工作日](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html)。单机的，备完“小游戏备案”就能上；能联机的，还得先做完“小程序备案”。不卖东西，就在[备案时](https://developers.weixin.qq.com/minigame/introduction/guide/zzsh-iaa.html)选“当前及未来均不需要开通虚拟支付”。名字里带英文或者“软件”两个字，要交软件著作权证书，所以就叫“丢方”。
4. **上线前**还要设适龄提示、写隐私说明，开局以前把《健康游戏忠告》全文摆出来（运营规范 3.2.6）。

能接着用的：规则引擎、机器对手的网络、规矩、地面和棋子的三维场景、大半的下棋逻辑。要从头做的：全部界面，现在是六千多行 Preact 和样式，那边只有一块画布；还有隔空对下，那边没有 WebRTC，要改用[微信自己的](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/lock-step.html)。

动手以前记住这几样限度：

- [主包 4 MB，连分包一共 30 MB](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html)。网页版光一种文字也有 5 MB 多，网络得放进分包。
- [WASM](https://developers.weixin.qq.com/minigame/dev/guide/performance/perf-webassembly.html) 只能从包里的文件打开，基础库 2.13.0 起，放在 Worker 里要 2.15.0 起。
- [Worker](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/workers.html) 一回只能开一个。现在的机器对手会同时用好几个，到那边想得慢。
- [WebGL2](https://developers.weixin.qq.com/minigame/dev/guide/game-engine/unity-webgl-transform/Design/WebGL2.html)：安卓的微信 8.0.24 起。苹果要开[高性能模式](https://developers.weixin.qq.com/minigame/dev/guide/performance/perf-high-performance.html)，官方劝 iOS 15.5 以上才用，内存也卡得紧，老机型只给 1 GB。

## 网页放在哪搭

- **大陆的服务器**：网站先要备案（[信息产业部令第 33 号](https://www.gov.cn/gongbao/content/2005/content_93018.htm)）。个人备案“不能涉及团购类、经营类、游戏类等内容”（[华为云](https://support.huaweicloud.com/icp_faq/icp_05_0136.html)）。所以个人走不通。
- **境外的服务器**，像 GitHub Pages：不用备案，通不通看运气。[GreatFire](https://en.greatfire.org/https/github.io) 从大陆测过 1185 个 `github.io` 底下的网址：152 个打不开，792 个时通时不通，135 个能开。
- **微信自己**也能拦。它的[外链规范](https://weixin.qq.com/agreement/weixin_external_links_content_management_specification)把“网页小游戏”（2.5）和没备案的链接（2.18.4）都算在违规里头。头一回被拦，改完能在那一页上点“申请恢复访问”。

没有两头都稳当的办法。所以网页、单文件、安卓版三样都备着，一样走不通还有两样。

## 试过哪些，没试过哪些

在电脑上，叫浏览器自称是微信，再把微信里没有的功能拿掉：

| 照谁的样子 | 用啥试的 | 试到什么程度 |
|---|---|---|
| 安卓上的微信 | Chrome | 中文、英文，390×700、360×640、360×560，还有横着的 800×340；存、发、拷、装、扫的地方都走过；字从 0.8 倍到 2 倍 |
| 安卓上的旧微信 | Chromium 86 | 请人、拷网址、残局、设置，中文 |
| 苹果上的微信 | WebKit | 下棋、请人、残局、棋谱、设置，中文；底下多出一条、窗口变矮也试了 |
| 电脑上的微信 | Chrome | 请人、残局、棋谱、设置，中文 |

拿掉的功能，安卓：分享、剪贴板、下载、开新窗口、装到桌面、不熄屏。苹果再去掉 Service Worker 和震动。

**真的微信，一部手机也没试过。** 最该看的是这几样：长按拓片能不能存；相机扫不扫得上；有没有声音，震不震；“···”发出去的是哪个网址，卡片长啥样；退出账号以后还剩下啥。

发布以前就能试。电脑上跑 `npm run dev -- --host`，把印出来的 Network 网址发给微信里的“文件传输助手”，手机连同一个 Wi-Fi，点开。那个网址不是 https，相机用不成，别的都能看。

## In English

First how to play and pass on the game inside WeChat. After that, for those who change the code or publish versions: what cannot be done there, why there is no mini program, and what to find out before making a mini game.

**None of this has been tried in the real WeChat.** It was tried on a computer that behaved as WeChat does; the details are at the end. “Second hand” marks what comes from other people’s blogs and posts, not from WeChat. The official pages, all in Chinese, were read on 24 December 2026.

### Playing in WeChat

Open a link a friend has sent you, or scan the code on their screen with WeChat’s own scanner. There is nothing to install.

- **WeChat stops you and says that this is not an official WeChat page** (非微信官方网页): it asks this about pages it does not know. If the address is right, tap “继续访问”. (Second hand.)
- **It loads forever**: the page is kept at GitHub, which can be reached from mainland China at some times and not at others. Try another network. If that does not help, ask your friend to [send the file](#if-the-page-does-not-open-send-the-file).

#### Passing something on

- **A game**: in the “Game book”, tap “Pass on”, then “Copy a link”, and paste it into the chat.
- **A rubbing**: hold the picture to save it or send it.
- **The page you are looking at**: tap ··· at the top right and send it to a friend. On Android they should get the very game or puzzle you see. On an iPhone they get the page you opened first (second hand, [reported to Tencent](https://github.com/Tencent/weui/issues/125)), so for a game use “Copy a link”.

#### Playing with a friend

- **Close by**: join the same Wi-Fi. Choose “Play” and “A friend far away”, and let them scan your screen with WeChat. A reply appears on theirs. Tap “Get the reply” and scan it, and the game begins.
- **Elsewhere**: this does not work in WeChat, which closes the page as soon as you go back to your chats, so that no reply can reach you. Do as the page says: tap ··· at the top right, open it in your browser, and invite or accept from there.

#### Where your games are

Inside WeChat only. **On an iPhone, games, results and settings are gone once you log out of WeChat**; [WeChat says so itself](https://developers.weixin.qq.com/doc/service/guide/h5/adapt_ios.html). For Android we found nothing, so expect the same. To keep them, play in the phone’s own browser or install the [Android app](android.md). To take along what you have played in WeChat, go to Settings, Move to another device, copy it as text, and paste it on the other side.

### If the page does not open, send the file

| They have | Send | Then |
|---|---|---|
| An Android phone or tablet | `diufang.apk` | WeChat adds “.1” to the name. Remove that, then tap it. See [the Android app](android.md) |
| A computer | `diufang.html` | Save it and double-click it |
| An iPhone or iPad | nothing | The file only opens as a preview in which no program runs. Open the [web version](https://boyugou.github.io/diufang/play/) in Safari |

`diufang.html` can be played on Android as well, but it takes some care: tap it, look for “用其他应用打开” (open with another app) and choose a browser. In an emulator of Android 16 it plays when it is opened from another app and a browser is chosen; the system’s own HTML Viewer runs no program, and then the file says what to do. That WeChat has such a button is second hand, and about other kinds of files; we found nobody who writes about `.html`. Where the Android app can be installed, it is the easier way.

### What cannot be done in WeChat

The code is in `src/wechat.ts`, and the rest of the app asks there. There is one rule: what would do nothing in WeChat is not shown.

| What | What the game does | Who says so |
|---|---|---|
| Saving files, installing | Does not offer it. A rubbing is a picture that can be held, a game can be copied as text | Second hand, [for example](https://developer.aliyun.com/article/906395) |
| A share sheet opened by the page | Does not offer “Send”; there is “Copy a link” | Android WebView has none, see [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share). Unclear on iPhones, so taken as missing |
| Copying through the clipboard | Uses only the old way. If that is refused too, the text lies there selected, to be copied by hand | Second hand |
| Text and picture of the card in a chat | Only title and address can be set. A picture needs a verified official account, a domain with a Chinese filing (ICP), and a server that signs | [Official](https://developers.weixin.qq.com/doc/service/guide/h5/jssdk.html) |
| A page that stays open for a while | Games with a friend are for people close by. For others it leads to the browser | Nothing official found; it is how WeChat behaves day to day |
| The camera | Used for scanning. Without one, the page asks for a photo instead | Tencent Cloud: iPhones [from iOS 14.3](https://web.sdk.qcloud.com/trtc/webrtc/doc/zh-cn/tutorial-05-info-browser.html); on Android a new WeChat has it [only after some time on Wi-Fi](https://web.sdk.qcloud.com/trtc/webrtc/doc/zh-cn/tutorial-06-info-faq.html) |
| Playing without a connection | Not mentioned inside WeChat | Not there in iPhone apps, unclear on Android |
| Vibration | Not there on iPhones, so not shown. On Android the switch stays and will probably work | By the [source of Chromium](https://github.com/chromium/chromium/blob/main/services/device/vibration/android/java/src/org/chromium/device/vibration/VibrationManagerAndroid.java) a page may do it if the app around it may, unless the phone is silent |

WeChat can make text up to twice as large (second hand). Pages for reading follow, up to 1.3 times; the board and the first page are full and do not.

### Why there is no mini program

Both ways were looked into.

**A shell with the web page inside: nobody may publish it.** A page in a mini program needs `web-view`, which personal accounts [may not use](https://developers.weixin.qq.com/miniprogram/dev/component/web-view.html), and a domain [with a filing](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/domain.html). A company does not help: by the [operating rules](https://developers.weixin.qq.com/minigame/product/) a game has to be published as a mini game (3.1) and an embedded page may not be used to get around the rules (2.8), and the [categories](https://developers.weixin.qq.com/miniprogram/product/material/) of ordinary mini programs have none for playing a game.

**A mini game: possible, but not made.** There is no web page in it, so the whole interface would have to be made a second time. WeChat’s developer tools need an account, and we have none: the result would be handed over without ever having run in the real WeChat. Rather nothing than something untried.

### Before making a mini game

Find out first, then begin:

1. **Account.** Private persons may register if they are 18, have a mainland Chinese identity and a WeChat account under their real name ([Tencent](https://kf.qq.com/faq/170109iQBJ3Q170109JbQfiu.html)). The choice between “mini game” and “other” is made on registering and is final.
2. **Category.** Private persons [may not choose](https://developers.weixin.qq.com/minigame/introduction/guide/type.html) cultural interaction, role play or card games. We found no official word on board games; years ago private board and card games were said to be refused (second hand). **Register, and look in the account whether the category is there. If not, stop here.**
3. **Filing.** [One or two working days at WeChat, 10 to 20 at the authority](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html). For a game that is played on one device the mini game filing is enough; one that is played online also needs the mini program filing. Nothing is sold, so choose [“no virtual payment, now or later”](https://developers.weixin.qq.com/minigame/introduction/guide/zzsh-iaa.html). A name with English in it, or with the word 软件, needs a software copyright certificate, so call it just 丢方.
4. **Before it goes online**: an age rating, a privacy statement, and the official advice on healthy gaming in full before play begins (rules, 3.2.6).

What can be used again: the rules engine, the networks of the computer players, the rule sets, the 3D scene with ground and stones, and most of the logic. What has to be made anew: the whole interface, now more than 6,000 lines of Preact and CSS, on a bare canvas; and playing with a friend, because there is no WebRTC, only [WeChat’s own service](https://developers.weixin.qq.com/minigame/dev/guide/open-ability/lock-step.html).

Limits to know beforehand:

- [4 MB for the main package, 30 MB in all](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/subPackage/useSubPackage.html). The web version is more than 5 MB with a single language, so the networks belong in a subpackage.
- [WASM](https://developers.weixin.qq.com/minigame/dev/guide/performance/perf-webassembly.html) only from files in the package, from base library 2.13.0, and inside a worker from 2.15.0.
- [One worker](https://developers.weixin.qq.com/minigame/dev/guide/base-ability/workers.html) at a time. The computer players now use several and would think more slowly.
- [WebGL2](https://developers.weixin.qq.com/minigame/dev/guide/game-engine/unity-webgl-transform/Design/WebGL2.html) on Android from WeChat 8.0.24. On iPhones only in [high performance mode](https://developers.weixin.qq.com/minigame/dev/guide/performance/perf-high-performance.html), advised from iOS 15.5, and with little memory: 1 GB on older models.

### Where the page can be kept

- **A server in mainland China** needs a filing ([order no. 33](https://www.gov.cn/gongbao/content/2005/content_93018.htm)), and a private filing [may not cover games](https://support.huaweicloud.com/icp_faq/icp_05_0136.html). For a private person this way is closed.
- **A server abroad**, such as GitHub Pages, needs none, and whether it can be reached is a matter of luck. Of 1,185 addresses under `github.io` that [GreatFire](https://en.greatfire.org/https/github.io) has tested from the mainland, 152 were blocked, 792 worked at times, and 135 were open.
- **WeChat itself** can block it, too. Its [rules for outside links](https://weixin.qq.com/agreement/weixin_external_links_content_management_specification) count web games (2.5) and links without a filing (2.18.4) as violations. The first time, access can be asked for again on the page that says so (申请恢复访问).

There is no way that is safe on both sides. That is why the web page, the single file and the Android app exist side by side.

### What has been tried, and what has not

On a computer, with a browser that says it is WeChat, and without the functions that WeChat lacks:

| Standing in for | Tried with | How far |
|---|---|---|
| WeChat on Android | Chrome | Chinese and English, 390×700, 360×640, 360×560 and 800×340 on its side; every place that saves, sends, copies, installs or scans; text from 0.8 to 2 times |
| An old WeChat on Android | Chromium 86 | Inviting, copying the address, a puzzle, the settings, in Chinese |
| WeChat on an iPhone | WebKit | Playing, inviting, a puzzle, the game book, the settings, in Chinese; also with the bar at the bottom that makes the window lower |
| WeChat on a computer | Chrome | Inviting, a puzzle, the game book, the settings, in Chinese |

Taken away on Android: sharing, clipboard, downloads, new windows, installing, keeping the screen on. On iPhones also the service worker and vibration.

**The real WeChat has not been tried on any phone.** What to look at first: whether a rubbing can be saved by holding it; whether the camera reads a code; whether there is sound, and vibration; which address ··· sends, and what the card looks like; and what is left after logging out.

This can be done before anything is published. Run `npm run dev -- --host` on a computer, send the “Network” address it prints to yourself in WeChat (文件传输助手, File Transfer), and open it on a phone in the same Wi-Fi. That address has no https, so the camera will not work; everything else can be seen.
