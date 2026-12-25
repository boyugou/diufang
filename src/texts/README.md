# Translating Diufang

Every text of the game is written in Chinese and in English, side by side in the source. Every other language is one file in this folder: `es.json` is Spanish, `ja.json` is Japanese. The website of the game has its texts beside its pages, in `site/texts`, and they come after those of the game. This page is for whoever translates, or corrects what somebody else has translated. You need nothing else: no code is changed, and the tool below tells you what is missing and what is wrong.

If you have only come upon a sentence that sounds odd, [tell us](https://github.com/boyugou/diufang/issues/new?template=wrong.yml) what it says and how you would say it. That is all it takes.

- [The game](#the-game)
- [How to work](#how-to-work)
- [Correcting a language](#correcting-a-language)
- [How it should sound](#how-it-should-sound)
- [The words of the game](#the-words-of-the-game)
- [What stays as it is](#what-stays-as-it-is)
- [Marks, numbers and other scripts](#marks-numbers-and-other-scripts)
- [Values in curly brackets](#values-in-curly-brackets)
- [Links and quotations](#links-and-quotations)
- [Room](#room)
- [The website](#the-website)
- [Before you say that it is done](#before-you-say-that-it-is-done)

## The game

Diufang (丢方, diū fāng) is a folk game from the villages of Guanzhong, the plain around Xi’an in China. Two people scratch a grid into the ground at the edge of a field and sit down on both sides of it. One takes pebbles, the other twigs, or whatever lies about; the game calls all of them stones.

1. **Placing.** They take turns to put a stone on a crossing, until every crossing has one. Four stones of one side on the corners of one box make a **square**. Whoever makes one takes a stone of the other side, any stone that is not itself part of a square. It stays where it is until the board is full, but it is dead.
2. **The exchange.** The board is full and nobody can move. So each side takes one stone of the other.
3. **Moving.** They take turns to move a stone along the lines, as far as the way is free. Every square that a move completes takes another stone. It pays to open a square of your own and close it again on the next turn.

Whoever has too few stones left to make a square has lost. The rules differ from one county to the next: on some boards a full line or a diagonal scores, too, or enemies can be surrounded. The game has a number of such sets of rules, and people can set down their own.

In the app one plays against the computer (six players of different strength), against somebody at the same screen or somebody far away. There are lessons, puzzles, a book of all games played, a page that looks at a finished game again, and a page on where the game comes from.

## How to work

`es` stands for your language here. Its id is in `src/languages.ts`. The commands are typed in the folder of the repository, and need Node.js 22 or later. If there is no folder `node_modules` in it yet, `npm install` comes first, once.

```
npm run texts es next 40            the next 40 texts to translate, and all that you have to know about each
npm run texts es take ../mine.json  hands your translations in, and says what is wrong with them
```

`next` shows every text with its key and with what kind of text it is:

```
1n46m9r  one of five small fields side by side (18, 8)
   zh  瞅两眼
   en  A glance
   !   how long one thinks about a puzzle, in homely measures from the shortest to the longest
   by  [A glance] | A sip of tea | A bowl of noodles | A pot of tea | Half a day
```

| | |
|---|---|
| `(18, 8)` | there is room for about 18 letters, and for about 8 in one word. One or two more do no harm |
| `!` | what one cannot see in the text itself. Read it: it often says that the first translation one thinks of is wrong |
| `by` | what stands beside it, in the same order; the text itself is in `[ ]` |
| `so` | what the English looks like once something is put into its values |
| `=` | a button or a page that this text calls by its name. You give it the same name here |
| `~` | on the website: how the game says the same, or how it writes a name that is in the text. Whoever comes from one to the other should know it again |
| `ru` | for Russian alone: how the Chinese names in it are written there |

Read all of a batch before you write any of it. Then write a file outside of the repository, for example beside its folder, with the key and your text for each, and hand it in with `take`:

```json
{
  "1n46m9r": "Una ojeada",
  "14j8mw9": "cuadrado"
}
```

What is **wrong** is not taken; it says why, so repair it and hand it in again. What **looks like** a slip is taken, and you are asked to look at it once more. If it is right as it is, there is nothing to do. Then ask for the `next` ones, until nothing is missing. They come in an order that helps: first the words of the game, then what the players and the shapes are called, then the lessons, then everything else, file by file, and the website at the end. If words of the game are there already when you begin, somebody has thought about them: keep to them.

- Never hand in a text that you have not understood, or English in the place of a translation. What you leave out is shown in English, and that is better than a guess. Say at the end which ones they are.
- Change nothing but your own language, and do not write into its file by hand: the tool keeps it in order.

## Correcting a language

Whoever reads the work of somebody else uses the same tool:

```
npm run texts es                   what the tool has found: missing, wrong, or to be looked at
npm run texts es read lessons      what is there in one part, by the names of files, with something in the place of the values
npm run texts es read 1n46m9r      one text or several, with all that `next` tells about a new one, and with `is` what stands there now
```

- Look first at what the tool has found. Then read everything, part by part or as a whole. The files themselves have the Chinese, the English and your language side by side, if you want to compare all three; only do not write into them.
- Collect your corrections in one file, each under the key that the text has already, and hand it in with `take`.
- Correct what is wrong, what one has to read twice, and what nobody would say. Leave what is only not the way you would have put it: whoever wrote it has weighed it, too.
- If you find a better word for a thing of the game, put it into the glossary **and** into every text that has the old one. `words` tells you which they are. The same goes for the name of a place, and for a button that other texts call by its name.
- Say what you have changed and why, a line for each kind of correction, so that the next one does not turn it back.

To see where a text stands, open [the game](https://boyugou.github.io/diufang/play/) and choose your language in the settings.

## How it should sound

Like people who sit on the ground together and play: plain, warm, a little dry. Short everyday words, whole sentences where the English has them. No advertising, no “please”, no jokes of your own, nothing explained that the text does not explain, and no exclamation marks except where the English has one.

- **Say what it means, not word for word.** The Chinese was written first. If you can read it, look at it: it is often shorter and closer to the ground. The English is a full translation, and you can work from it alone.
- **One word for one thing.** Once a square is called one thing, it is never called anything else.
- **Two words for two things.** “Play” is 开局, to begin a game, and 放一遍, to run through one. Most languages need two words there. That is why the Chinese stands beside the English.
- **Speak to one person, the way friends do**: tú, du, tu, ты. Where a language has no such form, be friendly and plain: です and ます in Japanese, without 敬語, and 해요 in Korean.
- **The player may be anybody.** Avoid forms that say whether it is a man or a woman, if that is possible without twisting the sentence. Where the past tense says it, as in Russian and Polish, take the present or a noun: «Победа за тобой», not «Ты выиграл».
- **In the lessons an old player speaks.** He sits across from the learner and says “I”, “my three stones”, “look”. He has patience and does not praise.
- The computer’s remarks on a game are sober: what happened, what would have been better.
- Buttons are short and say what they do, in the form your language uses on buttons.
- Traditional Chinese is a translation like any other, and not the same text in other characters. The Chinese here speaks as people do in Guanzhong (咋, 那搭, 耍); write as people speak where your readers live, with their words for screens and files.
- Write as a printed book does: see [marks, numbers and other scripts](#marks-numbers-and-other-scripts).

## The words of the game

The glossary comes first and decides what all the rest sounds like. Read all of its words before you choose any. Take those that a grandmother would use for a game with pebbles, not words from a book about chess. How free you are:

| | What it is | Your word |
|---|---|---|
| 子 stone | a playing piece of any kind, not only a real stone | what your language calls the pieces of go or of draughts, if that also fits twigs and apricot stones; otherwise the word for stone |
| 点 point | a crossing of two lines, where the stones stand | the word for a point or a crossing |
| 方 square | four stones on the corners of one box | the plain word for the figure. The boxes of the grid are not squares in this sense: they are boxes, and need another word |
| 溜 line; 边溜 edge line; 中溜 inner line | a line of the board filled from border to border with stones of one side | the plain word; it is also what is drawn on the board |
| 斜 diagonal; 通天 full diagonal | the same on a slant; from corner to corner | the plain word |
| 双方 double square | two squares side by side, six stones | plain |
| 大老虎爪, 小老虎爪 big and small tiger claw | the centre and four stones around it, far or near | keep the picture of a claw |
| 九宫 palace | the block of nine points in the centre with its diagonals | what your language calls the palace of Chinese chess, or palace |
| 丢子 place; 走子 move | the first and the last part of a game, and what one does in them | plain verbs |
| 掐 pinch | to take a stone of the other side. 掐 is what two fingers do when they nip something off | a homely word, as in English, if people understand it, or the usual one for taking a piece; `take` in the English is your ordinary word for it |
| 逼子 exchange | between placing and moving each side takes one stone | the plain word for a swap, a trade |
| 围 surround | to leave stones no empty point beside them, as in go | the word of go |
| 散子 loose stone | a stone that is part of no shape | plain: loose, single, free |
| 死子 dead stone | taken while placing, and still lying there | dead |
| 开方 open a square | to move a stone out of one’s own square, to close it again on the next turn | open and close |
| 倒头方 repeat square | the same square closed again, where that does not count | free |
| 长腿 long legs; 短腿 short legs | whether a stone moves any distance or one step | keep the legs |
| 撑死 blocked | nowhere to move | plain |
| 先手, 后手 first and second player | who places first | what is usual for games |
| 和棋 draw | nobody wins | what is usual for games |
| 高方 master; 吊方 kibitz; 臭方 stinker; 一梭 three straight; 半步子 half-stepper | what players in the northwest call each other | free, as long as it is something people would say |

The six players of the computer are people of a village: a small child, a young man who is quick and careless, a farmer, an old man who has played all his life, the best player for miles around, and the king of the game. Give them names one would use there. In sentences they have an article in English (“the Kid”); the ones without (“Kid”) stand alone.

The tool looks for your words in every text that is about them. A sentence may do without one, where it is clear what is meant. But if several have the same other word in its place, one thing has two names, and the tool says so. Where it is only another form of your word, tell it once how that begins:

```
npm run texts es words                 every word of the game: its forms, how many texts do without it, and what those often have in its place
npm run texts es words sdtdf8          one of them, with all the texts that do without it
npm run texts es words sdtdf8 muev     mover is also mueve, mueven, muevas
```

## What stays as it is

- **The name of the game** is **Diufang**, in Latin letters, and 丢方 in languages written with Chinese characters (丟方 in Traditional Chinese). It is never translated and never changes its form. Some languages have a name of their own for it: in Russian, Kazakh and Kyrgyz it is **дю фон**, as the Dungans say, who brought it to Central Asia. That is two words with a no-break space between them, in small letters within a sentence, never declined. `src/languages.ts` says so where it is the case.
- Chinese words that the English has, with their pinyin: “dead (死子 sǐ zǐ)” becomes “muerta (死子 sǐ zǐ)”. The tool misses them if they are gone.
- Points and moves: c3, c3-c4, d4xc3.
- Names of people and of places as your language writes Chinese names: Шэньси, 陝西. Russian does it by a fixed table, and the tool shows the result. Where your language has no way of its own, as in the English. Whichever it is, one place has one name in all texts. In Japanese and in Traditional Chinese they are written with your characters: 関中, 關中.
- three.js, Preact, Wi-Fi, WeChat, SIL Open Font License and other names of programs. Where a text says what to tap in another program (Share, Add to Home Screen), take the very words that this program shows in your language. If it does not speak your language, take the words that people see there instead, English or Russian, and put your own behind them in brackets where they help: “View More” (Yana koʻrish).

## Marks, numbers and other scripts

- **Quotation marks** are those of a printed book in your language, and never `"` or `'`: « » in French, Spanish, Italian, Greek, Arabic and everything in Cyrillic letters, „ “ in German and Czech, „ ” in Polish, Hungarian and Romanian, ” ” in Swedish, 「 」 in Japanese and Traditional Chinese, “ ” in most others.
- **A dash** is – or —, never a hyphen between spaces, and an ellipsis is one character: …
- **Every letter has its marks**: ё with its dots, ő and ű with their strokes, ș and ț with a comma and no cedilla, ʻ in oʻ and gʻ but ʼ in maʼno. Take care that no letter of another alphabet slips in because it looks alike.
- **Stops** are those of your language as well: । at the end of a sentence in Hindi, ، ؛ ؟ in Arabic, ; for a question in Greek. Thai has none: a space stands between two sentences, and nothing between the words of one. The browser knows where they end.
- **Numbers** are written with 0 to 9 in every language, because the game writes them so.
- **From right to left.** Write everything in the order in which it is read, with ( before a remark and ) after it. The screen turns it around, and c3-c4 or Diufang in the middle of an Arabic sentence runs the other way by itself.

## Values in curly brackets

Many texts have something put into them while the game runs. That stands in `{ }`. The names in the brackets are never translated, and what the English has, yours has too. Everything around them is yours, and so is the order. Below every batch it says what the names stand for.

`{who}` is the value as it is. `{Who}`, with a capital letter, is the same at the beginning of a sentence.

```
{Who} resigned                                  The Kid resigned
{Who} abandona                                  El Crío abandona
```

**Numbers.** `{n, plural, …}` chooses by the number, and `#` is the number. Write every form your language has: `one` and `other` in Spanish, `one`, `few`, `many` and `other` in Russian or Polish, `other` alone in Japanese, where `{n}` without any forms is enough. The tool says which one is missing. Put the whole sentence into each form, or at least every word that changes.

```
{n, plural, one {# turn} other {# turns}} to go
{n, plural, one {Falta # turno} other {Faltan # turnos}}
{n, plural, one {Остался # ход} few {Осталось # хода} many {Осталось # ходов} other {Осталось # хода}}
あと{n}手
```

`one` is not always 1: in Russian 21 and 31 take it, too, so the number has to stand in it. `=1 {…}` is for exactly this number, and stands beside the others. English writes small numbers as words, “three to go”; in your language they are digits. That is right.

**Who it is.** `{who, select, …}` chooses by who it is: `you` for the player, `pieces` for a side that is called by its stones (“the pebbles”, several), `name` for a name somebody has typed in, and `other` for one person such as the Kid. You may use it wherever there is a `{who}`, also where the English does not, and leave out the forms you do not need, but never `other`.

```
{Who} {who, select, you {win} pieces {win} other {wins}}
{who, select, you {Ganas} pieces {Ganan {who}} other {Gana {who}}}
```

**Shapes.** `{shape}` comes with its article, “a square”, and `{shapes, or}` joins several: “a square or a line”. Your language does that by itself, but where a word stands in quotation marks, `{idle, " or ", …}`, it is yours to translate. Of shapes you can ask for `square`, `line`, `diagonal`, `claw` and `any`, which is “a shape”.

**Values do not change with the sentence.** They go in as they are, in the form that your glossary has. A language with cases builds its sentences so that the plain form is right, with the value at the beginning or after a colon or a dash:

```
{Who} resigned             {Who} сдаётся                    not Партию сдал {who}
Against {foe}              Соперник: {foe}                  not Против {foe}
```

It is the same with endings that follow the sound of the word before them, as in Turkish, Hungarian, Kazakh or Mongolian: nobody knows which word will stand there. Something may be joined to a value only if it is right behind all of them.

```
Against {foe}              Rakip: {foe}                    not {foe}’ne karşı
```

Or give the forms yourself, where there are only a few:

```
{shapes, or, square {kwadrat} line {linię} diagonal {przekątną} other {{shapes}}}
```

For the six players it helps to treat them as names, without an article, if articles change with the case. `take` shows every such text with something put into it: read those lines, because that is where mistakes hide.

A line break is written `\n`. Keep as many as the English has.

## Links and quotations

Some texts lead somewhere. The words in the square brackets are yours. Where they lead stands in the round ones and stays as it is, to the letter:

```
Many also say that it “[began in Ningxia](@cnr)”.
Muchos dicen también que «[nació en Ningxia](@cnr)».
```

Every link of the English comes back, and none is added. Nothing stands between `]` and `(`. They may change places.

The page on where the game comes from quotes books and newspapers word for word. Render them as they are: as plain, as clumsy or as short, with nothing added, nothing left out and nothing explained. The page sets them apart by itself, so there are quotation marks only where the English has them. The Chinese stands upright there, in columns, and a `|` begins a new one. In your translation there is none, unless your language is written without spaces: then it stands upright, too, in columns of 14 characters at most. A new column begins after every comma, or, if you write any `|`, only there. The names of books and newspapers are translated where the English translates them.

## Room

The game is played on phones. Many texts stand in narrow places, and `next` says in brackets how many letters fit: in all, and in the longest word, because words are not broken. Look for a shorter word before you do anything else; an abbreviation is the last resort. If a long word is the only right one, a soft hyphen, written `\u00ad` in the JSON, shows where it may be divided.

Japanese and Chinese are counted in characters, and there a word may be as long as it is; Korean is counted in syllables. Only in the smallest fields, five beside each other, no more than three characters stand on one line: there `\u200b` in the JSON shows where a longer label may go on in a second one.

Where nothing is said, there is room enough. A translation may then be as long as it needs to be, but the English is a good measure.

## The website

Whoever comes to the website has most likely never heard of the game, and will not see the English either. So these texts have to be clear by themselves. They speak like the game does, and use its words. `next` offers them once the game is complete, or at any time with `site` at the end: `npm run texts es next 40 site`. Some of them are of a kind that the game does not have:

- **The title of a page** stands in the browser and in the list of a search engine. It has the name of the game in it, and the words with which people would look for such a game.
- **What a search engine shows below the title** is cut off after about 150 letters, or 70 characters. Say first what matters most, in plain sentences.
- **What a picture shows** is read to people who cannot see it. Say what is there, as the English does, and do not begin with “A picture of”.
- **Several texts in one** have ` | ` between them: the answers to a question, or a few lines. Leave a space on each side of the `|`. The kind of text says whether yours are as many as in the English and in the same order, or as many as you need.
- **What is printed on paper** has to fit on one sheet, which the English nearly fills. If you can say it in fewer letters, do.
- **What to tap on a phone** has the name that the phone gives it in your language, to the letter. If you are not sure of one, say so when you hand your work in.

## Before you say that it is done

```
npm run texts es                   what is missing, wrong, or has to be looked at
npm run texts es words             whether every thing has one word
npm run texts es read              everything you have written, with something in the place of the values
npm run texts es read lessons      the same for one part, by the names of files that `next` shows; `site` is the website
```

1. Nothing is missing and nothing is wrong. Of what is to be looked at, everything is either repaired or right as it is.
2. Read all of it once from beginning to end, as somebody who wants to play and has never seen the English. Whatever makes you stop is not good enough yet.

Then send in all files that the tool has changed, as a pull request. If you have never made one, [an issue](https://github.com/boyugou/diufang/issues/new?template=wrong.yml) with your texts and their keys in it does as well.

If you grew up with the language, say so when you hand your work in. Until somebody like you has read every text, the settings tell whoever chooses this language that a computer translated it (`read` in `src/languages.ts`).

The fonts are made afterwards by whoever takes in your work (`npm run fonts`), and until then the tool may say that some letters are lacking.

Later the game goes on changing. A text that is new is missing again, and one whose Chinese or English has changed a little keeps its translation, with the remark what it was made from. Hand it in again, changed or as it is, and the remark goes away.
