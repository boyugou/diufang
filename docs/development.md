# Development

For everybody who changes the code, people and agents alike. The conventions in short are in [AGENTS.md](../AGENTS.md); this is the long version, with what has been tried, what has not, and what to look out for.

- [Start](#start)
- [What has to be made again after which change](#what-has-to-be-made-again-after-which-change)
- [Where things are](#where-things-are)
- [The interface](#the-interface)
- [Languages](#languages)
- [Slow machines](#slow-machines)
- [The engine](#the-engine)
- [Releasing](#releasing)
- [What has been verified](#what-has-been-verified)
- [What has not](#what-has-not)
- [Where the rules come from](#where-the-rules-come-from)
- [Traps](#traps)
- [What could come next](#what-could-come-next)

## Start

Node 22 or later. Rust ([rustup.rs](https://rustup.rs) and `rustup target add wasm32-unknown-unknown`) only for changes in `engine/`.

| Command | What it does |
|---|---|
| `npm install` | fetches what is needed |
| `npm run dev` | the game, reloading as you edit |
| `npm test` | all tests in TypeScript, about a minute |
| `npm run texts` | how far every language is, and which texts are not written the way that translations need. The rest of what it does is in [src/texts/README.md](../src/texts/README.md) |
| `npm run test:engine` | the rules engine step by step against a second one that was written independently, about half a minute |
| `npm run build` | the web version, in `dist/` |
| `npm run build:single` | the whole game as one file, `dist/diufang.html` |
| `npm run budget` | fails when players would have to download too much |
| `npm run apk` | the Android app, in `android/build/`. Needs the Android SDK and a JDK, no Gradle |
| `npm run mac`, `npm run ios`, `npm run vision` | the apps for Mac, iPhone and iPad, and Apple Vision Pro, in `apple/build/`. Needs a Mac with Xcode 26, see [apple.md](apple.md) |
| `npm run release` | the HTML file, signed APK and notarized DMG together in `release/`. Use `npm run build:single` for the HTML file alone |
| `npm run site` | the website with the game under `play/`, in `site/dist/`. Its sheets to print and the cards that chats show for a link are made with Google Chrome; if one of them is missing or has no room for its words, there is no website. For all languages this takes half a minute, and from then on only those are made again that have changed (`.cache/prints`). `node site/build.mjs --pages` writes the pages alone, in four seconds and without the game or a browser |

## What has to be made again after which change

Generated files are committed together with what they come from.

| Changed | Run |
|---|---|
| `engine/src` | `npm run wasm`, `npm run test:engine` |
| `pack` or `unpack` in `eval.rs` | `npm run wasm` and `node scripts/pack-nets.mjs`. `src/nets/` and `src/engine/diufang.wasm` have to be made and committed together |
| the lines or diagonals that count in a rule set | the networks get another shape: delete that set from `models/` and `src/nets/`, then train again |
| text of the interface | `npm run texts update` brings the other languages in line, `npm run fonts` the characters, or new ones come out in a system font. First `pip install fonttools brotli` |
| what is said about the game outside of it, `src/content/phone.ts`, or a translation of it | `npm run texts update` writes the files of the apps, `*.lproj` for Apple and `res/values-*` for Android. Every build writes what the page says before the game is there |
| a translation in `src/texts/` | `npm run fonts` |
| text of the website, a translation of it, or what it quotes from `src/content/` and `src/texts/` | `npm run texts update` for the other languages, `npm run site:fonts` for the characters, with the same Python as above. A test says if one is missing |
| what the website asks about local ways of playing, `ASKED` in `site/pages/yours.tsx` or its text | by hand `.github/ISSUE_TEMPLATE/local.yml`, which asks the same. A test says where they differ |
| `src/scene/pieces` | `node scripts/portraits.mjs`, the pictures of the stones in the interface. For some of them only, name them behind it |
| a place, in `src/scene/places`, `ground`, `props` or `env` | `node scripts/places.mjs`, the photographs by which one chooses, or of some places only. A new average colour of the ground goes into `index.html` and `android/res/values/theme.xml` by hand |
| the ground, the title in it, the look of the stones | `npm run icons`, icons and loading picture, also of the Apple apps; then `node android/icon/pack.mjs` for the Android app |
| ink, paper margin and magenta slips of the interface | `node scripts/textures.mjs` |
| what the page asks of the apps, `Phone` in `src/android.ts` | by hand: `android/java/Main.java`, and `bridge.js` and `Game.swift` in `apple/App/` |
| anything one can see | `node scripts/pictures.mjs zh` and `en`, the pictures of the README, two minutes each; `node site/pictures.mjs`, the photographs of the website. Before a version goes to the App Store, `node scripts/store.mjs`, see [apple.md](apple.md#app-store) |
| the networks, trained again | `node scripts/levels.mjs <set>` measures how far apart the levels are. If they have drifted, add `--search` and put the line it prints into `WHIMS` in `levels.ts`. After long training the puzzles have to be made again as well |
| the parameters of a rule set | networks, levels and puzzles, all of them; then `docs/rules-research.md`, the written rules and the lessons that speak of it. A game written as a code carries a fingerprint of its rules, so the examples in `docs/notation.md` and `tests/notation.test.ts` and the games in `scripts/pictures.mjs` and `scripts/store.mjs` have to be written again if they use that set |

`portraits`, `places`, `icons` and `pictures` use the Chrome of this machine and a real graphics card.

## Where things are

| Path | What is there |
|---|---|
| `rules/presets.json` | the eleven rule sets, in the order in which they are shown: parameters, names and summaries in both languages, sources, and what we have added |
| `engine/src/rule.rs`, `rules.rs` | `Rule`, plain data, and `Game`, the tables made from it |
| `engine/src/small/`, `large/` | the two sizes of board for which the engine is compiled, each with its own types; `set.rs` has the sets of points of both |
| `engine/src/pos.rs` | positions, legal actions, placing, taking, the end. Taking a stone after a shape is an action of its own. `completes` says which shapes a move makes, `refusal` why a point cannot be chosen. `pos/lay.rs` takes positions laid out by hand |
| `engine/src/eval.rs` | the networks, their incremental update, the hand-written weights `crafted`, the compact format `pack` and `unpack` |
| `engine/src/search.rs` | the search |
| `engine/src/wasm.rs`, `api.rs` | what WebAssembly exports, and what does it for either size. Data goes through one shared buffer; there is no wasm-bindgen |
| `engine/src/puzzle.rs` | finds puzzles in games of the engine against itself. Never part of the WebAssembly |
| `engine/src/train.rs`, `lab.rs` | training, and `lab` with `bench` for speed, `match` for games between two networks, `balance` for the first move, `puzzles`, and `pack` |
| `engine/tests/reference.rs` | a second, plain rules engine, only there to be compared with |
| `models/`, `src/nets/` | the full weights from training (not in the repository) and the packed ones that ship |
| `src/engine/` | the engine from TypeScript, the encoding of rules in `rules.ts`, the search on several threads in `ai.ts`, `pool.ts` and `split.ts`, the six levels in `levels.ts` |
| `src/game/` | everything that does not care about the interface: one game on the board `table.ts`, a match `match.ts`, a match with a friend `friend.ts` and what is kept of it for another day `keepsake.ts`, lessons `lesson.ts`, puzzles `solve.ts`, positions laid out by hand `laying.ts`, reviews `review.ts`, written games `notation.ts`, what the game book can tell `book.ts`, the boards that lie on the ground beside the history `past.ts`, all that is stored in the browser `store.ts`, and the same packed for another device `archive.ts` |
| `src/content/` | what people read: rules, and in `lore.ts` where each set of them comes from, lessons, puzzles, glossary, and in `tradition.ts` the history of the game. `puzzles.json` is written by `lab puzzles`, never by hand |
| `src/scene/` | the picture in 3D: `stage.ts` runs it, `pointer.ts` follows the mouse and the fingers over it, `places/` with what belongs to each place alone, taken from `ground/`, `props/` and `env/`, the last for light and sky; `pieces/`, `marks.ts` for the marks in the ground, `pace.ts` for how much a machine can draw. The first place and the first pieces come with the program. Each of the others is a file that is fetched when somebody chooses it (`places.ts`, `pieces.ts`, `stock.ts`) |
| `src/audio/` | sound, all of it calculated, nothing recorded |
| `src/net/` | two devices, directly connected: codes, QR codes, coming back after a break, the messages. `session.ts` guards one principle: each side decides only what is its own to decide. A move, a resignation or a clock in the other one's name is not accepted |
| `src/ui/` | pages and controls. All controls are in `kit.tsx`, the ground of all styles in `ui.css`. `moving.tsx` takes everything to another device; `arrive.ts` unpacks it on the home screen of an iPhone |
| `src/i18n.ts` | `L('中文', 'English')`, `T` for the same in data, and `tr()`; messages with values in them, their plurals and lists |
| `src/languages.ts`, `src/texts/` | the languages of the game, and what all but Chinese and English say, one file per language. `speak.ts` fetches a language when it is chosen |
| `scripts/texts.mjs` | the tool for translators, `npm run texts`. `pairs.ts` finds the pairs in the source by its syntax, `notes.ts` has what one cannot see in a text, `check.ts` judges a translation, `translations.ts` reads and writes the files |
| `src/readers.ts` | checks what comes from outside: messages of the other device, invitations, what lies in the browser's store |
| `src/wechat.ts` | what WeChat's own browser cannot do, see [wechat.md](wechat.md) |
| `src/old.ts` | two functions that older browsers lack |
| `src/launch.ts` | the picture that an iPhone or iPad shows while the game starts from its home screen |
| `android/` | the Android app: a WebView, plus vibration, saving files and the back button |
| `apple/` | one app for Mac, iPhone, iPad and Apple Vision Pro, with a spatial board on visionOS and a window with the web version in it, see [apple.md](apple.md) |
| `site/` | the website, as HTML written at build time, and complete without a program. `make.tsx` lists its pages, `texts/` holds what they say, and `languages.ts` finds out which languages there are: menu, paths and `hreflang` follow from it. Rules, history, sources and glossary come from `src/content/` with the words of `src/texts/`. The photographs are taken in the scenes of the game, by `pictures.mjs` in `studio.html`; other drawings of boards come from `board.tsx`. The sheets to print and the cards for chats are pages, too, which `prints.mjs` prints while the site is built; they are not in the repository |
| `dev/` | pages to look at one thing alone: ground, stones, props, sound, engine, connection. `npm run dev`, then `/dev/<name>.html` |

The rules exist only in Rust. The interface asks the engine what is allowed. **Never write rules in TypeScript.**

## The interface

**The board is the ground.** The scene in 3D fills the screen behind every page. The interface is a few stone rubbings that lie on it: white on black, with a margin of rice paper. What is chosen is left white. The only accent is the magenta of woodblock prints (`Seal`), at most one per view, for the one thing that matters most there.

- Nothing may look like a control of the browser. Square corners, icons made of chiselled strokes.
- No dialogs. What can be undone is done at once, with a way to take it back; what cannot be undone takes two presses.
- Every default is chosen for somebody who plays for the first time. The default language is Chinese.
- Every sentence is written with `L()` in Chinese and English. The Chinese is the plain speech of the fields of Guanzhong; the terms are those of `src/content/glossary.ts`.
- The pair of both texts is what another language finds its own words by. So a text stands in the source as it is, and is a whole sentence: never a template, never glued from parts, for elsewhere the words come in another order. What changes in it is a value: `L('还有{n}步', '{n} to go', { n: num(left) })`. `src/i18n.ts` begins with the format, which is a small part of ICU MessageFormat; `npm run texts` and a test say where something is written otherwise. Values come as they are: `num` a number that Chinese and English write out, `called` a player, which a verb has to agree with, `aShape` a shape with its article.
- The stones of the two sides differ in **shape**, not only in colour.
- What the last turn has done stays to be seen until the next one, for whoever has looked away (`Table.trace`): a ring around its stone, the outline of a hollow where that came from, and what is left of a red ring where one was taken. While somebody has a stone in the hand, they make way for the points where it can go.
- Large text is set in ZCOOL XiaoWei. Its 一 is as thin as a thread, so large lines avoid it.
- A whole game can be played with the keyboard, and listened to with a screen reader (`src/ui/grid.tsx`). If the system asks for less motion, camera and shadows stand still.
- **The oldest browsers are Chromium 86, Firefox 101 and Safari 15**, because browsers and phones in China often carry old engines. Styles may not use `:has()`, `:is()` or a `translate:` of its own, and write `vh` before `dvh`. (Where the value has a `var()` in it, that does not help: such a declaration is only found to be wrong when the one before it is forgotten already. There it takes `@supports`.) Scripts may not use lookbehind in regular expressions, `findLast`, `toSorted` or `structuredClone`.
- **Where one plays and with what** is chosen on a page of its own, `#/scenery` (`src/ui/scenery.tsx`), with the place itself behind it. It leads back to where one was, into a running game as well. While a place is fetched and made, its photograph fills the window, out of focus (`src/ui/veil.ts`). What does not arrive leaves everything as it was, and a line says so.
- **A position laid out by hand** (`src/ui/laying.tsx`, `src/game/laying.ts`) lies on the same ground as everything else. While stones go down and come up, no rule is asked. Once somebody is done, `Engine.lay` takes the position or says what is wrong with it, and from then on it is a game without moves (`isUnplayed`), whole in its address, `#/position/P…`. What is passed on is `#/review/P…`, which leads here as well: versions without this page show the stones there, and would open their home page for the other. Games that begin from one are in the book like any other, but count neither as won nor as lost: whoever lays out the stones could decide that as well.
- Review, rubbing, puzzle, position and invitation show an address that opens them on another device, so that a browser, or WeChat, can pass on what is there. The page keeps its own address in `history.state` (`passable` in `src/ui/route.ts`). To know which page this is, ask `route`, never `location.hash`. Our own apps find their way back by the address alone, so there it stays the page's own.
- A panel says with `data-inset` which side it covers, and the camera makes room (`useView` in `src/ui/app.tsx`).
- On large screens the whole interface grows, and in windows narrower than any phone, where somebody has the browser enlarge its pages, it shrinks to fit (`src/ui/grown.ts`). Then `getBoundingClientRect` and `clientX` count pixels of the window, `offsetWidth`, `scrollTop` and styles count pixels of the interface. Whoever mixes them has to multiply or divide by `grown`. `vw` is a hundredth of the window; for what depends on its width on phones there is `--wide`, in pixels of the interface.
- What is stored in the browser is called `diufang.1.<name>` and goes through `kept` in `src/game/store.ts`. Its third argument says which values count (`src/readers.ts`). Whatever another version has stored, or what is damaged: what is understood is used, what is not is left alone but never thrown away, and is put back when the entry is written the next time (`onto`). What was only read is never written back.
- Whatever a player would miss on another device has to go into `src/game/archive.ts` as well: it reads by the same rules, adds and never takes away, and writes every entry once. Left out is what belongs to one device or one moment, such as `diufang.pace` or a lesson half done.
- What somebody wrote about a game lies in `diufang.1.remarks`, by the id of the game, and not in the game itself, because versions up to 1.1 drop whatever they do not know about a game as soon as they write the book. Later ones carry such a field along if it is no longer than 2000 characters (`carrying` in `src/readers.ts`), so a game may be given new ones. Check a new field where the store is read, not only in `src/game/archive.ts`: it may have come with somebody's archive through a version that did not know it.
- What came of games with people is counted from the games in the book (`scored` in `src/game/book.ts`), and only when a game drops out of the book does its result go into `diufang.1.past`. Results against the engine go into `diufang.1.tally` as each game ends.

## Boards with more than eight lines

They are drawn on the same piece of ground, with their lines closer together. How close is one number, `pitch` in `src/scene/layout.ts`: 1 for up to eight lines, 8/15 for fifteen. Stones, furrows, names and marks take their size from it, and whatever is done only for large boards asks whether it is below 1.

- All stones of the same shape are drawn in one call (`src/scene/pieces/crowd.ts`), for there can be 225 of them. What differs from stone to stone stands in a small texture.
- On a phone fifteen lines are about 21 pixels apart, and a fingertip covers 50. So a finger that rests has a magnifying glass over it (`src/scene/loupe.ts`), on every board whose lines are less than 40 pixels apart in the middle. Between two points a finger means the one where something can be done (`Layout.meant`), and what it does in the last tenth of a second before it is lifted does not count.
- A tap is over before the glass is there, and by published figures for touch every few taps would hit a neighbour. So where lines are less than 32 pixels apart, which is on phones, a tap only aims: the stone hangs over its point (`Table.aimed`, and `Laying.aimed` while a position is laid out), the glass stays open there, and the bar asks for another tap. That one counts on the stone, on the glass and on the words in the bar; within 0.7 seconds of the first it may be a point and a half off, for nobody corrects anything so soon. Later, one on a free point beside the stone aims anew. The stone is let go of by a tap beside the board, a hint, taking back, and whenever it is no longer one's turn.
- One tap is enough for a pen, for a finger that has rested under the glass for half a second, where only one point can be chosen, and for a stone that goes one step along a line.
- Two fingers bring one closer, and so does a wheel (`src/scene/closer.ts`): a part of the picture fills the window, so what lies under a finger stays there. Nobody needs that in order to play. One finger means what it always does, and two place nothing: whatever the first had begun is taken back when the second comes (`src/scene/fingers.ts`). The way back is in the corner on every page (`Whole` in `src/ui/app.tsx`). The board also comes back by itself: for a new game, at the end of one, on another page, when a phone is turned, and as soon as something happens or can be done where one does not see it.
- Marks are the stronger, the closer the lines are (`uFirm` in `src/scene/marks.ts`), for on so many points nobody finds a faint one.

## Languages

The game speaks thirty languages. Chinese and English stand in the source, side by side. Every other language is a file in `src/texts/`, written with the tool for translators ([src/texts/README.md](../src/texts/README.md)), never by hand. What a language does not have is shown in English.

- **When a text changes**, both texts together lead to its translations, so in the other languages it is a new one. `npm run texts update` takes a translation over if only the Chinese or only the English has changed, and keeps in mind that somebody has to look at it. Run it with `npm run fonts` and commit the files together with the source. Nothing breaks if something stays untranslated; `npm run release` mentions it.
- **Whoever translates sees one text after the other, and not the page.** What the tool can find out it says by itself: what sort of place it is, how much room there is, what stands beside it. The rest is written down in `scripts/notes.ts`: what each file is about, what the values are, and a note on every short text that means nothing without its place. A test says when a new file or value is not in there; whether a new short text needs a note, only its author knows.
- **Another language** begins with a line in `src/languages.ts`. There it can have a name of its own for the game (`game`), and look after neighbours who have no file (`also`: a browser in Slovak is offered Czech). From then on `npm run texts <id> next` hands out what there is to translate, and once there is a file, the game offers the language. Then `npm run texts update`, `npm run fonts` and `npm test`, which also says when Xcode has to be told of the language (`knownRegions` in the project). And somebody has to look at every page, first on a phone of 320×568: what fits there fits everywhere.
- **Who has read it.** As long as nobody who grew up with a language has read all its texts, the settings say below its name that a computer translated it, and lead to the place where to report what sounds odd. `read: true` in `src/languages.ts` takes that line away.
- **What can be written**: languages in Latin, Cyrillic, Greek and Arabic letters, Hindi, Thai, Vietnamese, Japanese, Korean and Traditional Chinese. `SCRIPTS` in `scripts/fonts.py` has two fonts for each of these, one for the large lines and one for the small ones, both under the SIL Open Font License; a new one needs its name in `src/content/credits.ts` and in the notices. Philosopher lacks some letters of Central Europe, so `compose` puts them together from its own letters and accents. The other scripts of India would need fonts that nobody has looked for yet. In a script whose letters join or melt into one another (`JOINED`), every letter can be there and the word still be wrong: look at real words, beside the same words in the whole font.
- **A language is fetched when somebody chooses it**: 40 to 55 KB of words, and the fonts of its script, 30 to 45 KB for Latin, Cyrillic, Greek, Arabic, Thai or Vietnamese letters, 100 for Hindi, 115 for Korean, 385 for Japanese and 500 for Traditional Chinese. Nothing changes before all of it is there. From then on it is kept for playing without a connection, and a new version brings it along (`LATER` in `src/sw.ts`). The single file and the apps have all languages in them.
- **Before there is a game** the page speaks the language that somebody has chosen, or else that of the browser; to all others it speaks Chinese and English. The same holds if there can be none: an old browser, no graphics card, no connection. These sentences stand in `src/content/phone.ts`. The page has them in two languages and asks for a small file with those of a third (`scripts/early.ts`), so that nobody waits for thirty of them; the single file has all of them inside.
- **An installed game** has its name, its shortcuts and the line in the question before it in the language of the game: every language but Chinese has a web manifest of its own, which the build makes out of sentences that the game has anyway (`scripts/manifests.ts`). When the language changes, Chrome looks again only if the link in the page is replaced, not if its address is.
- **Styles never ask for one language.** `data-words` on the page says how words behave: `spaced` as in English, or `dense` as in Chinese, without spaces, and set in columns on the title page. `data-script` is there for what depends on the letters alone: `--em`, how wide they are on average, and `--lines`, the least that two lines are apart. Arabic, Hindi and Thai have marks above and below their letters. So every line height below 1.5 that is for words is written `max(1.2, var(--lines))`, which a test sees to, and a box that cuts off what reaches out of it needs a little padding below.
- **Words do not break**, so where fields stand side by side, the longest word decides how large all of them are written. `together` in `src/ui/kit.tsx` counts its letters, without the marks above and below them, and `ui.css` explains what is made of them. Thai has no spaces between its words: the browser is asked where they end, and in one that cannot tell (Chromium 86, Firefox before 125) a long label is written smaller. How much room a place has is written down in `KINDS` in `scripts/pairs.ts`; the tool passes it on to translators. A word that is too long is cured with a shorter one, not with smaller letters.
- **From right to left.** In Arabic every page turns round (`rtl` in `src/languages.ts`, `dir` on the page). What belongs to one side is written for both: `margin-inline-start`, `padding-inline-end`, `text-align: start`. For `left` and `right` Chromium 86 has nothing like it, so such a rule has a partner beside it that begins with `[dir='rtl']`. A test finds what was forgotten, and has the list of what stays as it is (`STAYS` in `tests/styles.test.ts`): the board and all that is drawn on it, and time. The red thread of a review runs from left to right, and so do the buttons that wind a game (`InTime` in `kit.tsx`). An icon that points somewhere turns if it is one of the `TURNS` in `icons.tsx`; the arrow keys go where they point (`arrow` in `keys.ts`). Moves, names of points and all else in other letters would come out in pieces in an Arabic sentence, so `src/i18n.ts` puts two signs around them that nobody sees (`apart`). No sentence has to care for that itself.
- **The list of languages** has the order of `src/languages.ts`, and those that the browser asks for come first. It stands in two, three or five columns, whatever the window has room for (`.speech` in `ui.css`): thirty names fit into 320×568, and in a lower window they scroll. The website lists them in the same order; a test compares the two.
- **Days, months, lists and percentages are written by the browser.** Their characters stand in no text of ours, so `scripts/fonts.py` asks for them (`unwritten` in `scripts/letters.ts`). Chromium has no months, weekdays or words for “and” in Uzbek, Kazakh, Kyrgyz and Mongolian, so these stand in `src/calendar.ts`. After adding a language, look at its dates in Chrome.
- What only one of the two source languages needs may be missing in the other: a value in curly brackets counts as missing from a translation only if both have it.
- **The website** is in the languages of the game. It has texts of its own in `site/texts/`: Chinese and English are the source, and all others are written with the tool for translators, like those of the game. A language has pages as soon as nine tenths of these texts are there (`ENOUGH` in `site/languages.ts`); the build says what is still in English. Everything else follows from that: paths, menu, sitemap, the page for lost visitors, sheets, cards, and the language in which the game opens for whoever comes from there. A language of the game that has no pages yet is named on the front page, with a way into the game (`MORE` in `site/pages/front.tsx`). Nobody is sent to another page than the one they asked for. If their browser prefers a language that is there, the page offers it in one line, and it is the one that the game would choose. The game leads to the website in its own language, so a new one needs its pages in the same version; a test says so. What has been published keeps its address: a chat goes on asking for the picture of a link that was sent long ago.
- **The fonts of the website** are cut to what its pages say; `site/faces.ts` says what is in which file. A page fetches the two of its own script, those of Chinese only for the Chinese words that are on it, and `names`, the font that the game has for its own list, for the names of the languages. Without pictures a first page is 65 to 80 KB in most languages and 200 in Japanese.
- **How a language is set**, in which places a line does not end, is written down in `CLOSE` and `WHOLE` in `site/render.ts`, not in the texts. `together` in the same file keeps the last words of a paragraph in one line. On phones Chrome divides long words, where it knows the language. Where nothing stands between the words the browser has to know them: Chrome ends a line of Japanese where a reader would pause, other browsers wherever the language allows it (`--keep` in `site.css`).
- **Long words.** No window is known when a page is written, but how long its words are is. `site/measure.ts` measures them in the fonts they are set in, and the renderer writes down how many em the longest word of a heading takes (`--long`). In `site.css` a heading has no `font-size` but a `--size`, and the column it stands in has a `--room`: it is as large as it wants to be, or as lets that word stand in one piece. For a name on a photograph the `--room` is that of the photograph, and one that is too long for it has two lines. What else depends on how long words are is decided by the same widths in the components: from which window on the pages stand beside each other at the top, how many names stand in a row, where a button gets a row to itself. So a new language needs no sizes of its own, and a new heading in a narrow column needs a `--room`.
- **The website from right to left.** Its styles are written once, from left to right, and the build makes a second sheet out of them for Arabic (`site/mirror.ts`). Rules for what lies on a photograph have a comment before them, `not mirrored`, and stay as they are.

## Slow machines

`src/scene/pace.ts` has seven steps, from a fine picture in 4K to a plain one of half a million pixels. The name of the graphics card gives a first guess, then the measured speed moves it up or down, and the result is remembered in `diufang.pace`. In the settings one can fix detail, sharpness, frames per second and how many cores the computer may think with. While nothing moves, nothing is drawn.

## The engine

- **Two sizes of board**: up to 64 points, and up to fifteen lines by fifteen. All that depends on it is one code, compiled twice. In `small` a set of points is one machine word and an action has 16 bits, in `large` four words and 32 bits. So the small boards are as fast as if there were no others, and every rule is still written once. TypeScript does not notice the difference: the fields of an action lie in the same places, and `at`, `mkMove`, `fromOf` and `toOf` in `engine.ts` put it together and take it apart. Whoever does that by hand gets it wrong from the 129th point on.
- **Evaluation**: an n-tuple network. Every window of 3×3 points looks up a table, and so do every full line and diagonal that counts and the number of stones of both sides. The sum is the log-odds that the side to move wins. Windows that mirror each other share a table. Placing and moving have four phases each with weights of their own. Where dead stones stay on the board, placing has windows of 2×3 as well, which can tell a dead stone from an empty point. It was chosen because in Diufang everything turns on local shapes, and because lookups are fast enough for a deep search. It needs only the processor.
- **One network for all large boards**: its windows are blocks of 3×3 and 2×2 points. Only the two lines next to an edge are special, and all blocks further in are alike, so they share their tables, whatever the size of the board. Lines and diagonals have no tables there. It is trained on fifteen lines by fifteen, and on any size from nine lines up it scores 0.94 or more against the hand-written weights (100 games each, 1000 nodes per move).
- **Training**: games against itself, 800 nodes per move. The target is half the result of the game and half the score of the search, fitted by logistic regression with AdaGrad. Every third generation plays 400 games against the champion and replaces it unless it loses. **Positions met inside the search are sampled, too**, each with a search of its own as the target: most of what the search has to judge are positions after a bad move, and those never come up in good games. This alone made `qifang` 211 Elo stronger (95% interval 187 to 238).
- **Search**: iterative deepening with PVS, transposition table, killer moves and history, late move reductions, pruning near the leaves, a quiescence search over captures. Tried without gain: null move (−55 Elo), transposition table in the quiescence search (−34), continuation history (−4).
- **Search on large boards**: hundreds of actions are legal, and nearly all of them are beside the point. Once every one has had a look, the search goes on with the best 24 (`WIDE` in `search.rs`), and near the leaves with fewer than on small boards. At 10,000 nodes a move that is worth 90 Elo.
- **Several cores**: without SharedArrayBuffer, which needs response headers that neither the single file nor most static hosts can give. Every worker has a table of its own and answers yes-or-no questions of the kind “is this move worth at least that much” (`split.ts`).
- **The limit of quiet moves**: a game in which nobody takes anything for a while ends by the rules. How far away that limit is changes what a position is worth, so the keys of the transposition table and the table of stone counts take it into account.
- **Files of the networks**: entries that are symmetrical are kept once, rounded to 4, stored as differences to the phase before, then packed with gzip; 3.8 MB for all eleven. Rounding to 4 costs nothing, rounding to 8 about 30 Elo, leaving out rare patterns more than 20.
- **Rules of one's own**: `netFor` in `rules.ts` finds a network of the same shape; all large boards have the same. If there is none, the hand-written weights play.
- **Six levels**: 1 to 5 all “play by eye”. `EYES` in `levels.ts` says how far they look, how much they overlook, how greedy they are and how fond of playing beside the last stone. On top comes some whim, whose size `WHIMS` was measured for every network, so that each level wins about three games in four against the one below (2000 games per level, 75% to 82%; rules of one's own have no network, 64% to 89%). How much they look at is counted in positions, not in time, so they are equally strong on every machine, and the moment they take is only for show. Level 6 is the full search, for 1.4, 2.9 or 4 seconds depending on the settings. It wins 92% to 100% of 40 games against level 5; that step is meant to be there.
- **Puzzles**: `engine/target/release/lab puzzles <set> models/<set>.bin <puzzles> <games>` adds to `src/content/puzzles.json` until the set has that many. That a solution is the only one holds for the network they were made with, so after long training the old ones have to be taken out of the file and all made again. There are 639: 140 for `wufang`, 139 for `qifang`, 40 for each of the others. Among the two hundred stones of a large board one more or less decides nothing, so its puzzles come from endings that are made up: a crowd of stones, spread by chance over one part of the board, from which the engine plays on (`beginning` in `puzzle.rs`). How hard one is depends on how deep the hand-written weights have to search for its hardest move. Three right moves or more make it one level harder, four or more, or three quiet ones in a row, another one.

### Training again

```bash
scripts/train-all.sh
```

This takes 188 minutes in all and uses every core; `THREADS=10` in front leaves some free. A `4` behind it trains four times as long. It goes on from the networks in `models/`, or in a fresh clone from those in `src/nets/`, and packs every set into `src/nets/` as soon as it is done. It can be stopped at any time, but then the whole script has to be stopped. A network that does not beat the old one does not replace it.

Score against the hand-written weights with 3000 nodes per move, 200 games: `shiwufang`, `ningxia`, `yanan`, `weifang` and `xinjiang` above 0.99, `qifang` 0.98, `liuzhou` 0.97, `qiafang` 0.93, `wufang` and `dabian` 0.91, `wuhu` 0.86. The last generations scored only 0.49 to 0.55 against their champion, so as much training again would gain little. For `shiwufang` that took three times as long as for the others: the second 45 minutes made it 207 Elo stronger, the third 160.

### Who has the better start

The final networks against themselves, 10 ms per move, 400 games per set (their ids in `rules/presets.json`), give or take 0.045. The score is that of the first player, a draw counts half.

| Set | Score of the first player | First wins, second wins, draw | Moves on average | Reached the limit of quiet moves |
|---|---|---|---|---|
| `qifang` | 0.57 | 53%, 39%, 7% | 110 | 20% |
| `wufang` | 0.61 | 33%, 10%, 57% | 67 | 65% |
| `shiwufang` | 0.34 | 34%, 66%, 0 | 580 | 1% |
| `qiafang` | 0.73 | 70%, 23%, 7% | 87 | 29% |
| `ningxia` | 0.45 | 35%, 46%, 19% | 125 | 19% |
| `xinjiang` | 0.39 | 28%, 50%, 22% | 105 | 22% |
| `yanan` | 0.34 | 27%, 58%, 15% | 84 | 15% |
| `liuzhou` | 0.52 | 32%, 28%, 40% | 84 | 40% |
| `wuhu` | 0.63 | 60%, 35%, 5% | 41 | 5% |
| `dabian` | 0.64 | 61%, 35%, 4% | 45 | 4% |
| `weifang` | 0.80 | 80%, 20%, 0 | 89 | 0 |

If `wufang` counted the stones that are left, this would be 0.90: the number of points is odd, the first player has one stone more and wins by doing nothing. So at the limit of quiet moves `wufang` counts who has taken more (`quietResult: 2`). That is our own decision. Strong players therefore draw often; levels 1 to 5 against themselves give the first player 0.53 to 0.63, with 6% to 36% draws.

In `qiafang` the first player is better off as well. Counting what was taken only brings 0.72 down to 0.67, so it stays as it is recorded in Shaanxi, and the stones left are counted.

In `wufang`, `liuzhou`, `wuhu` and `dabian` a side that cannot move has not lost: there is another exchange (`stuck: 2`). If it lost, as in the seven by seven game, two or three games in ten would be over a few moves after the board is full.

## Releasing

The web page follows `main` by itself: every push runs the checks and then publishes the site and the game (`.github/workflows/pages.yml`). Sheets and cards that have not changed since the last time are kept from then, so it takes a few minutes. The files for downloading are made on the owner's machine, because the key that signs the Android app never leaves it.

Every release includes **diufang.apk, diufang.html and diufang.dmg** from the same version. A missing file, an APK signed with another key or a Mac build without a stapled notarization ticket blocks the release.

1. Raise `version` in `package.json` and write the section in [CHANGELOG.md](../CHANGELOG.md). Run `npm test` and `npm run test:engine`. Commit and push to main, then wait for the checks.
2. Build `npm run apk` with the [Android release key](android.md) and `npm run mac` with [Developer ID and notarization](apple.md#a-version-for-the-mac) from that commit. If built separately, copy the signed APK to `android/build/diufang-<version>.apk` on the Mac. It needs Android SDK build tools and Java 17 or later to verify the APK, without the signing key.
3. Run `npm run release -- --github` on the Mac to build the single HTML file, check all three downloads and prepare the notes locally. Inspect the files in `release/`.
4. Tag that clean commit with `git tag -a v<version> -m "Diufang <version>"` and `git push origin v<version>`. Run `npm run release -- --publish`. It repeats the checks, uploads all three files to a draft and checks each SHA-256 on GitHub before publishing. If an upload fails, inspect the draft and resolve the failure before publishing.
5. Check the “Release downloads” workflow, which downloads and verifies all three public files even for a release made by hand. Update the [Homebrew cask](apple.md#a-version-for-the-mac) and run “Website” once more by hand so the site offers the new Android app.

Four things hold from the first release on:

- **A rule set that has been released never changes under its `id`**, and neither does the order in which the engine lists the legal moves. A stored game is a list of numbers in that order, and with other rules it would be read wrongly. A changed set gets a new `id`.
- If the meaning of a message between two devices or the format of `Engine.save` changes, raise `PROTOCOL` in `src/net/protocol.ts`, so that two versions notice that they cannot play together. Old saves have to stay readable: games that began from a set-up position are stored like that.
- What somebody has packed to move to another device (`src/game/archive.ts`) has to stay readable, however long the file has been lying around. It begins with `diufang1x`; another format gets another number.
- The id of the Android app, `com.boyugou.diufang`, and its signing key can never change, or phones take the next version for another app. The key is in `~/.config/diufang` and needs a backup. The rest is in [android.md](android.md). The Apple apps go by the same id, see [apple.md](apple.md#what-can-never-change).

## What has been verified

- **Rules**: the eleven sets and 500 random combinations, 100 of them on large boards, compared step by step with the second engine over random games: legal actions, board, phase and result are the same.
- **WebAssembly and native engine agree**: 2688 searches gave the same move, score and number of nodes, so what was measured natively holds for the app.
- **Speed**: 3.2 to 5.5 million nodes per second and thread on an M5 Max, 2.0 to 3.9 million on fifteen lines.
- **Browsers**: Chrome, Firefox and WebKit, all pages, in the sizes of phones, tablets, laptops and large screens, in Chinese and English. The main pages in the iPhone simulator (iOS 26.5).
- **Thirty languages**: by program 59 states of the game in each of them, every page and a game in all its phases among them, in Chrome, in five windows from 320 × 568 to 1280 × 800. What remains are names that end in an ellipsis on narrow phones, and one row of letters a little over 10 pixels high on the narrowest. By eye every page in the first fifteen, some 170 pictures for each language and size, and the pages in Arabic, Thai and Hindi. Five pages of each in Firefox and WebKit, the main ones in Arabic, Thai and Hindi in a real Chromium 86. Whole games in Russian, one of them at a distance. Words and fonts are fetched only when somebody chooses a language, stay without a network, and a new version brings the new ones along (Chrome and WebKit). The single file has them all inside, and its title page can be used after 1.7 seconds on a processor slowed down six times, as soon as with fifteen.
- **Places and pieces**: each of the ten places and nine sets by eye, in wide windows and in upright ones. All of them chosen one after the other in Chrome and in a real Chromium 86, in Chrome without a network as well, in the web version and in the single file. Somebody in the middle of a game of 1.3.0, by lamplight and with dates, gets 1.4.0, finds all of it as it was, and has the new places there without a network (Chrome, WebKit, and the app on Android 13).
- **Around the game, where it speaks neither Chinese nor English**: what the page says while it loads and where it cannot run, in Turkish, Arabic and Japanese (Chrome, and WebKit for the preview of the file); the notices of the Android app in Turkish and Arabic (emulator, Android 13); the name below the icon in seven languages (iPhone simulator, iOS 26.5; in Kyrgyz it stays Diufang, which iOS itself does not speak); what Chrome offers to install, before and after the language changes.
- **The single file**: opened from the disk in Chrome, Edge, Firefox and WebKit. It plays, a game is still there after closing, and it makes no network request. On Android 16 it starts from the Files app and from another app when a browser is chosen. The previews of an iPhone and of Android's HTML Viewer run no scripts; there the file says how to get to the game.
- **Offline and updates of the web version**: it plays on without a network or a server. A new version is not mentioned during a game, only on the home page, and changes when one agrees. If the browser throws the stored files away, they are fetched again.
- **Moving to another device**: from Safari to the home screen of an iPhone, with 300 games, and of an iPad, both in the simulator (iOS 26.5). As a file, out and in again: on that iPhone's home screen, in our apps for iPhone and Android (emulator, Android 13), and in Chrome, the single file included. As text: in the same apps, on the iPad too, and in Chrome. A text damaged or cut at any place, and a device with games of its own.
- **Positions laid out by hand**: from an empty board through a game to its review, and on by link and as text, in Chrome, Firefox, WebKit and a real Chromium 86. 225 stones put down by finger, one by one, on a screen 390 pixels wide, and played on from there. Of 440 random ones in all eleven sets the engine took 412, and each of them came back the same out of a link and out of text, with a game of up to 40 actions behind it. Versions 1.0.1 and 1.1.0 open such a link and can play on from there; 1.0.1 does not know 十五方 and calls the link damaged.
- **Two devices**: the three engines in all nine pairs, codes of about 130 characters, twenty kinds of interruption, 330 turns on fifteen lines. All on one machine.
- **An invitation whose page is not there when the reply comes**: closed, loaded again up to eight times, written twice, opened in two tabs, and answered by versions from 1.0.1 on. On one network the first reply always leads to the game. Between two simulated routers it cannot once the page of the host has been away, and there the page says so and writes another one.
- **QR codes**: our own reader finds 95% of 17 kinds of difficult pictures, that of macOS 64%.
- **The website in thirty languages**: by program every page of all of them in Chrome, in thirteen windows from 320 to 1920 pixels wide, six pages of each in Firefox and WebKit in four windows, and those of nine languages in a real Chromium 86: nothing is cut, no word is broken, nothing lies on top of something else. By eye in Chrome every page in Russian and in Arabic, on phones and on a laptop, in Arabic on paper too, and the main ones in Kyrgyz, Hungarian, Thai, Hindi and Japanese. The menu and the line that offers a language by keyboard, by mouse and without JavaScript in Chrome, Firefox and WebKit, by eye in Chromium 86 as well. The form, the board to touch and the way into the game, in Russian, in Chrome, Firefox and WebKit. The sheets and cards of most languages by eye; every build checks that all of them have room for their words, and two builds print the same files.
- **Picture**: the lowest step shows its first image after 2 seconds on a processor slowed down six times. By pixels and operations an Intel HD 520 and an Adreno 610 should reach 60 frames per second with it.
- **Android**: whole games in emulators of Android 12, 13 and 16, every page on 11, only the notice about an old WebView on 7.0. No move is lost in the background or when the system ends the app. Details at the end of [android.md](android.md).
- **Mac, iPhone and iPad**: whole games on macOS 26.5 and in the simulators of iOS and iPadOS 26.5, each with the app ended by force in the middle and no move lost. Every page on the iPhone, every size of window on the iPad. Details at the end of [apple.md](apple.md#what-has-been-tried-and-what-has-not).

## What has not

- Nobody who grew up with the game has played it here. All strength was measured between engines, and no expert has read the rules.
- Of the thirty languages, nobody who grew up with one of the twenty-eight beside Chinese and English has read its texts, in the game or on the website. One language model wrote each of them, another compared all of it with the Chinese and the English. What an iPhone calls its buttons in these languages was written from memory, and no Dungan has been asked about the names in Russian.
- No real phone, no old laptop, no Windows. A real Chromium 86 was opened and played a whole game; Firefox 101 and Safari 15 were only compared with tables of features.
- Nobody has installed the web version on an Android phone in a language other than Chinese. Chrome has the name for the icon made on a server, which has to find the page on the internet.
- The Apple apps have not run on a real iPhone or iPad, on an Intel Mac, on macOS 27 or on any system before 26. On iOS 27 the simulator reached the main menu. The iOS and Mac packages passed upload validation and went to App Review. Spatial board checks are recorded in [apple.md](apple.md#spatial-board).
- Sound was only measured (loudness, clipping, noise). **Nobody has listened to it.**
- Two devices were never in two different networks. Some public Wi-Fi keeps devices from seeing each other. Two networks can only be connected with the help of a public STUN server, and with some mobile networks not even then. The interface says so.
- No QR code was read with a real camera.
- That Safari erases games after a long absence, and not those of the home screen and the Dock, was read and not waited for.
- Whether games come along to the home screen of a real iPhone or iPad, or on any system but 26.5. If they do not, copying them as text remains. Nobody has put the game into the Dock of a Mac yet.
- WeChat's browser was imitated, never opened. What to look at first on a phone is at the end of [wechat.md](wechat.md).

## Where the rules come from

- [rules-research.md](rules-research.md) (in Chinese) has the source of every rule and how reliable it is. The rule pages in the game also say what is on record and what we have added.
- The main sources are the article 方棋 in the Chinese Wikipedia, a blog post, the entry 关中掐方棋 in Baidu Baike and the gazetteers of Shaanxi's counties, which the [province's gazetteer office](https://dfz.shaanxi.gov.cn/zslm/fzzlk/xbsxsxz/) has scanned and opened to everybody. All 162 volumes of cities, counties and districts on that shelf have been searched, and 63 of them write about the game. The text that comes with the scans is full of errors, so what is quoted has been read in the picture of the page.
- Most worth finding are two articles. 《民间搁方活动》 by 赵建立, a teacher in Yichuan, was in the journal 《体育文史》, says the gazetteer of Yichuan (p. 851) and not when; the books hardly say how the game is played in the north, and that may be where it stands. The other is 《浅谈陕西民间棋种——丢方（二）》 in 《安康文化》, which we know only from excerpts in search results, and its page is gone:
  http://dfz.shaanxi.gov.cn/sqzlk/dqcs/dacswz/aks_16206/akwh20164/201702/t20170221_899100.html
- Still open: how many stones a full line of seven takes (one, two, three and seven are all on record; we take three), how 带斜 and 田方 are played, whether Guanzhong limits opening and closing the same square, and where fifteen lines are played: the largest board in a book has thirteen.
- `weifang` is an attempt: the records only say that stones can be surrounded.

## Traps

- **The loss on held-out positions says nothing about strength.** A network with a lower loss can be much weaker. Only games tell.
- **Compare strength by processor time per thread**, as `lab match` does. By the clock, a busy machine bends the result.
- **Divide the learning rate by the number of features**, or every step on a large board overshoots and training makes the network weaker.
- **If stones in a square can never be taken, games once went on for ever**: opening and closing counted as a new square each time, and the count of quiet moves began again. Now it does so only when a stone is really taken.
- **`begin`, for searches on several threads, first has to load the history of the position**, or taking a stone writes past the end. `tests/engine.test.ts` has a test for it.
- **Do not shrink the WebAssembly with binaryen's `Features.All`.** It writes an encoding of imports that Node 22 cannot compile, and saves only 13 KB.
- `three` stays at 0.180: materials change pieces of its shaders with `onBeforeCompile`. An upgrade means looking at every place again.
- The QR reader only knows error correction level M. Change `qr.ts` and `reader.ts` together.
- `ui.css` comes after the styles of the pages, so it wins where both weigh the same.
- `PLAQUES` in `stage.ts` repeats the sizes of a few panels from `ui.css`, so that the camera stands right in the first frame. Change both.
- **What `useEffect` returns runs late.** Since version 11 Preact leaves off only some time after the component has gone, and then its refs are empty already. Whatever watches the size of something belongs into `useLayoutEffect`.
- On screens with a fractional pixel ratio the pieces of a border image end between two pixels and leave a line as thin as a hair. So every border lies on the same colour.
- **Safari erases everything a page has stored when the player stays away**: up to Safari 17 after 7 days, from 18 on after 30, and only days on which Safari is used count. [WebKit's commit](https://github.com/WebKit/WebKit/commit/4506123001) says so; [Apple's page](https://webkit.org/tracking-prevention/) still says 7 for all. Apps on the home screen are exempt, but have a store of their own, so the first start from there needs a connection even if Safari has the whole game already (tried in the simulator, iOS 26.5). For the Dock of a Mac we conclude the same from [Apple's help](https://support.apple.com/en-us/104996). In `src/pwa.ts`, `forgetful` tells where this holds and `byHand` which menu leads out of it. The steps to the home screen are those of iOS 26.5, looked up in the simulator; older systems have no “…” and no “View More”. Against a full disk, `navigator.storage.persist()` helps in Chrome and on the home screen; [Firefox would ask the player](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).
- **Games reach the home screen of an iPhone in the address of the icon.** Without a manifest, Safari gives the icon the address of the page, with everything behind the #. So `index.html` keeps the manifest from iPhones and iPads, the page `#/moving/home` has the whole archive in its address, and `src/ui/arrive.ts` unpacks it at the first start. Only that page does this, because Safari's share menu passes on the address as well. 300 games and 300 puzzles make an address of 74,000 characters, and iOS 26.5 gave five million back whole. Without a manifest `display-mode` says nothing there; `navigator.standalone` does.
- On the home screen of an iPhone, a link with `download` only shows the file. There, and in our apps on a phone, files go through the share sheet (`bySheet` in `src/ui/review.tsx`).
- **Since iOS 26, the strip behind the clock ignores `theme-color`.** It takes the colour of what is fixed to the upper edge of the page, if that has a background and is at least 6px high, and looks again only when something comes there or goes. The same holds for the lower edge, behind Safari's own bar. `src/pwa.ts` therefore shows a line in the colour of the ground there, for a fifth of a second.
- While nothing sounds, browsers do not carry on a change of loudness made with `setTargetAtTime`. `fade` in `src/audio/desk.ts` therefore sets its end down as well.

## What could come next

- Ask old players in Guanzhong to play it, and to say what is wrong with the rules and the words.
- Readers for the twenty-eight languages that a computer translated, and more languages. It takes somebody who speaks one, and [one page to read](../src/texts/README.md).
- Ask a Dungan from Kazakhstan or Kyrgyzstan to play it in Russian, and to say whether these are the words, and the rules, that they know.
- Verify camera scanning and direct play on physical iPhones and iPads.
- A mini game for WeChat; [wechat.md](wechat.md) says what that would take.
