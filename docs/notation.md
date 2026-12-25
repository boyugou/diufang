# 棋谱的写法

一盘棋能写成两种样子：给人看的文字，和塞进链接里的一串字母。读写都在 [`src/game/notation.ts`](../src/game/notation.ts)，规矩由引擎把关，写错一步都读不进来。

An English summary follows the Chinese text.

## 文字

```text
丢方棋谱

规矩：五方（wufang）
先手：我
后手：庄稼汉（机器）
日期：2026-12-24 18:40
结果：先手赢（对家子不够了）

丢子
1.   b3             2.   b2
3.   c3             4.   c2
5.   b4             6.   c4
7.   a4             8.   a3
9.   d4             10.  c1
11.  b1             12.  e2
13.  d2             14.  c5
15.  d3             16.  a2
17.  b5             18.  e3
19.  a5xc4          20.  d1
21.  d5             22.  e4
23.  e1             24.  e5
25.  a1

逼子
26.  xb3            27.  xc5

走子
28.  b2-b3          29.  b1-b2
30.  c1-b1          31.  b4-c4xb3
32.  b1-c1          33.  c4-b4xa3
34.  c1-b1          35.  b4-c4xa2
36.  b1-c1          37.  a1-b1

逼子
38.  xb5            39.  xd1

走子
40.  c1-d1          41.  a5-c5xd1
42.  c2-c1          43.  b2-c2xc1

逼子
44.  xa4            45.  xe5
```

### 棋步

先手坐在近处。竖线从左往右叫 a、b、c，横线从近往远数 1、2、3，所以先手的左手角是 a1。

| 写法 | 意思 |
|---|---|
| `d4` | 丢一子在 d4 |
| `d4-d7` | d4 的子走到 d7 |
| `a5xc4` | 丢在 a5，成了形，掐掉 c4 |
| `d4-d7xc3xe5` | 走一步，掐两子 |
| `xb3` | 逼子的时候掐 b3，或者让出自己的 b3 |

一家下完一手，连同这一手掐的子，算一个回合，占一个号。号码是给人看的，读的时候不核对。

### 开头几行

| 中文 | 英文 | 写什么 |
|---|---|---|
| 规矩 | Rules | 规矩的名字或者代号；自家定的规矩见下面 |
| 先手 后手 | First Second | 谁下的：`我`、名字，机器写成 `庄稼汉（机器）`。两行都是名字，就是两个人坐在一搭下的，里头没留名字的写成 `?` |
| 日期 | Date | `2026-12-24 18:40` |
| 结果 | Result | 谁赢了，怎么赢的。按规矩分出输赢的，以引擎算出来的为准；认输、说和、超时、没下完，以这一行为准 |
| 备注 | Note | 给这盘棋写的一句话，最多六十个字。说到哪个点的，写在括号里，像 `备注：（c3 那一子丢得好）` |
| 摆法 | Position | 不是从空盘下起的才有，里头是编过码的局面 |

备注加括号，是为了不认得这一行的老版本：括号里的它跳过去，棋照样读得了。这句话自己带的括号，那时候写成 `〔〕`。

哪一行没有都行。没写规矩，就挑头一套每一步都说得通的，能正好下完的优先。

### 随手写也认

- 全角半角、大写小写、换行、空格、逗号、分号，都不计较。
- 走子可以写 `-`、`—`、`→`、`~`，掐子可以写 `x`、`×`、`掐`、`吃`、`提`。
- 括号里的话、行首的 `>`、`!` 和 `?` 会跳过去。整行没有棋步的话当批注，也跳过去。
- 别的看不懂的，会指出是第几行、哪几个字；不合规矩的一步，会说为什么走不得。

### 自家定的规矩

```text
规矩：自家规矩（7x7 hand=25,24 centerFirst=1 placeMode=2 press=2 pressFirst=1 moveFirst=1 slide=1 lineEdge=3 lineInner=3 quiet=20）
```

开头是竖线数乘横线数，三道到十五道都行；`hand` 是两家各有几子。其余的等于平常值就不写：

| 名字 | 平常值 | 意思 |
|---|---|---|
| `centerFirst` | 0 | 1 头一子丢在正当中 |
| `noCorners` | 0 | 1 四个角不丢子 |
| `placeMode` | 0 | 丢子时成了方：0 不掐，1 当时拿走，2 掐死留在盘上，丢完再拿，3 先记着，丢完一起掐 |
| `press` | 0 | 丢完逼子：0 不逼，1 丢子时没人掐过才逼，2 每盘都逼 |
| `pressBonus` | 0 | 1 丢子时只有一家记了数的，他多掐一子，没记数的一家也掐一子 |
| `pressFirst` | 0 | 谁先逼：0 先手，1 后手，2 先成方的 |
| `moveFirst` | 0 | 谁先走：0 先手，1 后手，2 先逼的 |
| `slide` | 0 | 0 一次走一格，1 顺着线走几格都行 |
| `palace` | 0 | 1 正中画九宫，里头能斜着走 |
| `square` | 1 | 一个方掐几子 |
| `lineEdge` `lineInner` | 0 | 边溜、中溜掐几子 |
| `diag` | 0,0,0,0,0,0 | 三斜到八斜各掐几子 |
| `tigerBig` `tigerSmall` | 0 | 大、小老虎爪掐几子 |
| `protect` | 0 | 方里头的子：0 有散子就掐不得，1 永远掐不得，2 随便掐 |
| `loseBelow` | 4 | 剩下不到几子算输 |
| `stuck` | 0 | 没路走：0 算输，1 对家让出一子，2 再逼一回子 |
| `quiet` | 0 | 各走几步没人掐子就停，0 不限 |
| `quietResult` | 0 | 停下来：0 和棋，1 剩子多的赢，2 掐得多的赢 |
| `repeat` | 0 | 连着掐：0 随便，1 同一个形不能连掐，2 同一枚子不能连掐 |
| `surround` | 0 | 1 能把一片子围死提走 |

### 残局

有摆法、没有棋步的，就是一个残局。

```text
丢方残局

规矩：五方（wufang）
该谁：先手（走子）

５●＋＋＋●
４＋○○＋＋
３＋○＋＋＋
２＋＋○＋＋
１●＋＋＋●
　ａｂｃｄｅ

○ 先手，盘上 4 子
● 后手，盘上 4 子

摆法：UgGzTQvq15OAFd32SoOvLp
```

当中的图是给人看的：○ 是先手的子，● 是后手的子，＊ 是丢子时掐死、还没拿走的子，＋ 是空点；英文里两家的子画成 Ｏ 和 Ｘ。读的时候只认“规矩”和“摆法”两行，别的都跳过去。

## 链接

`#/review/P34k8JPWKgdqg7CVcdGQE2vIRzY2she`

上面那盘棋全在这 31 个字母里，不用服务器。文字里的备注和时分不带，日期带着。

`#/review/PLXIHCHNYQZ6m2tORvRFfbL7PGoj`

残局也是这么写，只是没有棋步。

`P` 开头，末两位是校验，中间是一个 62 进制的大数，数字、大写、小写依次当 0 到 61。读的时候一样一样往外取，取一样就除一回：

1. 规矩，32 种里的一种：0 是自家规矩，后面跟着每一项的值；31 也是自家规矩，盘上有过了八道线的，后面的项一样，只是取值的范围大些；从 1 起是 `SETS` 里的那几套。
2. 两家是谁，各 8 种：0 人，1 到 6 机器的本事，7 带名字的人，后面跟着名字。两家都是 7，就是两个人坐在一搭下的，没留名字的一家，名字是空的。
3. 是不是从空盘下起。
4. 怎么完的：0 由规矩说了算，不用记步数；认输、超时、说和、没下完，后面跟着谁赢和一共几步。
5. 棋步。每一步都是引擎列出的合法走法里的第几个，走法按编号从小到大排。能成方的、挨着上一子的，占的份额大，花的位数就少。
6. 剩下的数是日期，从 2000 年 1 月 1 日算起第几天，0 是不知道。

份额和次序都是写死的：改了，别人存着的链接就打不开了。同一个代号的规矩也一样，要改就另起一个代号。要换写法，开头换一个字母。

## In English

A game can be written down as text for people, or packed into the last part of a link.

```text
Diufang game

Rules: Little Five (wufang)
First: Me
Second: Farmer (engine)
Date: 2026-12-24 18:40
Result: first player won (opponent had too few stones)

Placing
1.   b3             2.   b2
3.   c3             4.   c2
5.   b4             6.   c4
7.   a4             8.   a3
9.   d4             10.  c1
11.  b1             12.  e2
13.  d2             14.  c5
15.  d3             16.  a2
17.  b5             18.  e3
19.  a5xc4          20.  d1
21.  d5             22.  e4
23.  e1             24.  e5
25.  a1

Exchange
26.  xb3            27.  xc5

Moving
28.  b2-b3          29.  b1-b2
30.  c1-b1          31.  b4-c4xb3
32.  b1-c1          33.  c4-b4xa3
34.  c1-b1          35.  b4-c4xa2
36.  b1-c1          37.  a1-b1

Exchange
38.  xb5            39.  xd1

Moving
40.  c1-d1          41.  a5-c5xd1
42.  c2-c1          43.  b2-c2xc1

Exchange
44.  xa4            45.  xe5
```

The first player sits at the near side. Columns are letters from the left, rows are numbers from the near side, so a1 is the corner by the first player's left hand. `d4` places a stone, `d4-d7` moves one, and an `x` goes before every stone that is taken. During the exchange, and when a side has to give up a stone of its own, a turn is only `xb3`. A placement or a move and the stones it takes are one turn with one number. The numbers are not checked.

`First` and `Second` say who played: `Me`, a name, or a level of the engine, as in `Farmer (engine)`. Where both are names, two people played at one board, and `?` is whoever of them gave none.

`Note` is a line that somebody wrote about the game, of up to 60 characters. Where it speaks of points it stands in brackets, as in `Note: (c3 was the one)`, and brackets of its own turn into `〔〕`. Versions that do not know this line skip what is in brackets, so they can still read the game. Links leave the note out.

Every header line may be missing. Without `Rules`, the game belongs to the first shipped rule set under which each turn is legal, and preferably to one under which it ends where the text does. If the rules decided the game, the engine says who won. Otherwise the `Result` line does. `Position` appears only if a game did not begin on an empty board.

Capitals, full-width letters, line breaks, commas and other dashes or crosses do not matter. Whatever stands in brackets, lines without a move, `!`, `?` and a leading `>` are skipped. Anything else that cannot be read, and any turn that breaks a rule, is reported with its line.

House rules are spelled out in the `Rules` line: columns by rows, from 3 to 15 each, both hands, and every field that differs from the usual value in the table above.

A text with a `Position` and no moves is a position for somebody to play from.

```text
Diufang position

Rules: Little Five (wufang)
To play: First (Moving)

５Ｘ＋＋＋Ｘ
４＋ＯＯ＋＋
３＋Ｏ＋＋＋
２＋＋Ｏ＋＋
１Ｘ＋＋＋Ｘ
　ａｂｃｄｅ

Ｏ First, 4 on the board
Ｘ Second, 4 on the board

Position: UgGzTQvq15OAFd32SoOvLp
```

The drawing is for people: Ｏ is a stone of the first player and Ｘ one of the second (○ and ● in Chinese), ＊ a dead stone that is still on the board while stones are placed, ＋ an empty point. Only `Rules` and `Position` are read, everything else is skipped. In a link a position is a game without moves.

The code in a link is one large number in base 62, with `P` in front and two characters behind that show whether it arrived whole. Each choice is taken off the number by division, in the order listed above. The first says which rules: 0 for house rules, 31 for house rules with more than eight lines, whose values have wider ranges, and the numbers from 1 on for the sets in `SETS`. Two people at one board are two names there, and one of them may be empty. A turn is not named but counted among the legal ones, in ascending order of the engine's action numbers, and likely ones cost less. These shares and this order must never change, and neither may a rule set that has been published under a name, or links that people have kept will stop working.
