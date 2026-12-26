![A board scratched into the earth with a stick, the name 丢方 carved beside it, an enamel mug and a rough bowl](docs/home.en.webp)

# Diufang

[中文](README.md) · **English**

A board game from the fields of Guanzhong, the plain around Xi’an in northwest China. At the midday rest two people scratch a grid into the ground. One picks up pebbles, the other breaks twigs, and they take turns to put them on the crossings. Four stones around one box make a square, a *fang*, and a square lets you pinch one of the other side’s stones off the board.

Play against the machine, against somebody beside you, or against a friend far away. It is free, without advertisements and without accounts.

**[Play it now](https://boyugou.github.io/diufang/play/)** · [See the website, with a board to print](https://boyugou.github.io/diufang/en/)

Many older people in Guanzhong know this game, and very little of it was ever written down. We have gathered what is on record, with its sources, and would like to hear [how it was played where you come from](https://boyugou.github.io/diufang/en/yours/).

## Take it home

| On | Do this |
|---|---|
| Mac | [Download diufang.dmg](https://github.com/boyugou/diufang/releases/latest/download/diufang.dmg) On macOS 12 or later, open the disk image and drag Diufang into Applications. To bring over games from your browser, choose “Move to another device” in the game settings. |
| A computer | Download [diufang.html](https://github.com/boyugou/diufang/releases/latest/download/diufang.html) and double-click it. It opens in your browser, ready to play |
| An Android phone or tablet | Download [diufang.apk](https://github.com/boyugou/diufang/releases/latest/download/diufang.apk), tap it and follow the steps. [Step by step](docs/android.md) |
| An iPhone or iPad | Open the [web version](https://boyugou.github.io/diufang/play/) in Safari, then tap …, Share, View More and “Add to Home Screen” in turn, skipping what is not there. The first time you open it from there, be online |

Once you have opened it, it works without a connection. The game starts in Chinese; “English” is at the top right, and twenty-eight more languages in the list beside it. If you are new to the game, begin with “Learn”; it takes a few minutes.

The web version can also be played inside WeChat, with a few limits: see [Diufang in WeChat](docs/wechat.md#in-english).

![A square: a red thread runs around four pebbles, and the twigs that may be taken are ringed](docs/game.en.webp)

## What is in it

- **Six opponents**, from the Kid, who has just learned the game, to the King. They learned it by playing more than three million games against themselves, and they think on your own machine.
- **Eleven regional rule sets**, from the small board of five lines to the great one of fifteen. Each says which of its details are recorded and which are our additions. If your village plays differently, change a set to suit, with up to fifteen lines each way.
- **Where it comes from**: layer by layer, from a tournament in 2024 down to the last years of the empire. The ground shows the board and the pieces of the record you are reading. With twenty names for the game, what the players say themselves, and what nobody has found yet, each with its source.
- **Twelve lessons**, learned by playing.
- **Puzzles**: one is set out every day, and there are more than six hundred, from a glance to half a day. You can also set up a position of your own and send it to a friend.
- **Reviews**: a red thread runs through the whole game and shows where it turned, and what would have been better.
- **Games with a friend elsewhere**: scan a code or send a line of text, and the two devices talk to each other directly. There is no server in between.
- **Ten places and nine sets of pieces**: earth in the shade of a tree, a threshing floor, a stone table, a brick yard, a riverbank, the eaves on a rainy day, snow, a warm kang, lamplight, and a yard with lanterns at the New Year; pebbles and twigs, apricot stones and tile shards, sheep droppings and reeds, corn and black beans, dates and ginkgo nuts, bottle caps, coins and porcelain shards, black and white stones, jade discs and jade blocks.
- **Thirty languages**: Chinese (simplified and traditional), English, Russian, Spanish, Portuguese, French, German, Italian, Polish, Turkish, Vietnamese, Indonesian, Malay, Dutch, Swedish, Czech, Hungarian, Romanian, Uzbek, Ukrainian, Kazakh, Kyrgyz, Mongolian, Greek, Arabic, Hindi, Thai, Japanese and Korean. All but Chinese and English were translated by a computer, and nobody who grew up with them has read them yet: if a sentence sounds odd, [tell us](https://github.com/boyugou/diufang/issues/new?template=wrong.yml). To repair one, or to add another language, takes no programming, only [one page to read](src/texts/README.md).
- It can be played with the keyboard alone and with a screen reader, and older phones and computers get a lighter picture by themselves.
- No account, no advertising, and nothing is collected. [Privacy](PRIVACY.md) has the details.

![Four phone screens: a lesson, a game by lamplight, a puzzle on snow, a review](docs/phone.en.webp)

## The eleven rule sets

| Rules | Board | What is different |
|---|---|---|
| Guanzhong Seven | 7×7 | The commonest in Guanzhong. Squares take a stone even while placing; seven in a line take three |
| Little Five | 5×5 | The shortest, over in minutes. Start here |
| Great Fifteen | 15×15 | The largest: well over a hundred stones a side, and a game that can fill an afternoon. People who play it told us; no book has it yet |
| Huaxian Pinch | 7×7 | A palace at the centre, where stones may move diagonally; one step at a time |
| Ningxia Fangqi | 7×8 | Played at the ethnic games. Squares are tallied while placing and paid out together |
| Xinjiang Fangqi | 7×7 | Listed regional heritage. Tallied first too; a full line takes two on the edge, three inside |
| Yan’an Square | 6×6 | Edge lines take one, inner lines two. Blocking the enemy does not win: you lift a stone of your own |
| Six States | 6×6 | A cousin from Anhui, Hubei, Hebei and Shandong. A line of six takes two |
| Five Tigers | 5×5 | From Shandong. Diagonals count too; a corner-to-corner line takes five |
| Manchu Big Edge | 5×5 | From the northeast. Adds two kinds of tiger claw |
| Encircling Seven | 7×7 | Groups can also be surrounded, as in Go. That it was played is recorded, how is not: this is our reconstruction |

![Great Fifteen in the snow: fifteen lines each way, red dates against ginkgo nuts](site/pictures/set-shiwufang-1200.webp)

Where all this comes from, and how sure we are, is in the [research notes](docs/rules-research.md) (in Chinese). If you know the game from home and played it differently, please [tell us](https://boyugou.github.io/diufang/en/yours/). It takes a few taps and no account.

![The same game in ten places](docs/grounds.webp)

## Working on it

The rules and the search are written in Rust and compiled to WebAssembly. The picture is drawn with three.js, the interface with Preact. You need Node 22 or later.

```bash
npm install
npm run dev
```

Rust is needed only for changes in `engine/`. How to help is in [CONTRIBUTING.md](CONTRIBUTING.md#contributing), how the code is laid out, what has been tested and what to look out for in [docs/development.md](docs/development.md). The format of written games is in [docs/notation.md](docs/notation.md).

## Licence

Diufang is released under the [Apache License 2.0](LICENSE). The libraries and fonts in it have licences of their own, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
