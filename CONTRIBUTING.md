# 帮一把

[English](#contributing)

## 你下过丢方？

这比改代码要紧。一个县一个下法，书上写下来的没几句，多半都在会下的人嘴里。

你们那搭咋下，跟这里哪里不一样，[来说一声](https://boyugou.github.io/diufang/yours/)：想得起的点一点，再写两句，发过来就行，不用注册，一句也行。能写上是哪个县哪个村、大概哪些年、跟谁学的，就更好。家里有县志、旧报纸、老照片提到它，拍下来贴上。

你说的会写进[规则考](docs/rules-research.md)，注明是谁讲的；不想留名，说一声就不写。记载是记载，我们自己补的是我们补的，两样从来分开写。

## 哪里不对

机器判错了，字写错了，在你的手机上打不开，都到[这里](https://github.com/boyugou/diufang/issues/new/choose)说。写上版本（设置 › 关于）、什么手机或者浏览器。跟哪一盘棋有关，就在棋谱里点“拷成文字”，一起贴上。用哪种语言写都行。

哪种文字里有句话别扭，也能自己动手改，不用懂程序：照[这一页](src/texts/README.md)做（英文）。

## 改代码

- 要大改，先开个 issue 说说，对下棋的人有啥好处。
- 约定都在 [AGENTS.md](AGENTS.md)，代码怎么分的在 [docs/development.md](docs/development.md)。人和 AI 一样照着来。
- 提交以前跑 `npm test`；动了 `engine/`，再跑 `npm run test:engine`。
- 界面变了，附上截图：手机和电脑，中文和英文。
- 不要抄 GPL 项目的代码。交来的东西都按 [Apache-2.0](LICENSE) 发布。
- 提交记录里的邮箱谁都看得见，用 GitHub 给的 noreply 地址就行。

---

# Contributing

## Have you played it?

That matters more than code. Every county has its own way to play, little of it was ever written down, and most of it lives in the people who know the game.

If it was played differently where you come from, [tell us](https://boyugou.github.io/diufang/en/yours/): tap what you remember, add a line or two, and send it on. No account is needed, and one sentence is enough. Better still with the county and village, roughly the years, and from whom you learned it. If a county chronicle, an old newspaper or a photograph mentions it, take a picture and add it.

What you say goes into the [notes on the rules](docs/rules-research.md) with your name, or without it if you prefer. What is on record and what we have added ourselves are always kept apart.

## Something is wrong

A wrong decision, a wrong word, a phone on which it does not open: [say so here](https://github.com/boyugou/diufang/issues/new/choose). Give the version (Settings, About) and the phone or browser. If it is about a certain game, choose “Copy as text” in the game book and paste that, too. Write in any language.

If a sentence sounds odd in your language, you can also repair it yourself, without programming: there is [one page to read](src/texts/README.md).

## Changing the code

- Before a large change, open an issue and say what players get from it.
- The conventions are in [AGENTS.md](AGENTS.md), the layout of the code in [docs/development.md](docs/development.md). They hold for people and agents alike.
- Run `npm test` before you commit, and `npm run test:engine` after changes in `engine/`.
- A change one can see comes with pictures: phone and computer, Chinese and English.
- No code from GPL projects. Contributions are released under [Apache-2.0](LICENSE).
- Everybody can read the address in a commit. GitHub's noreply address is fine.
