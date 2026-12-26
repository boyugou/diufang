# 丢方 Diufang

A folk board game from Guanzhong, as a polished open-source web app: PWA, single HTML file and Android app.
It also keeps a tradition: what is on record about the game, and where, matters as much as the app.
**Read [docs/development.md](docs/development.md) before starting**: where things are, the conventions of the interface, what has been verified and what has not, how a release is made.

## Commands

- `npm run dev` / `npm run build` / `npm run build:single`: the web app, and the whole game as one HTML file
- `npm test`: everything in TypeScript, about a minute. One file: `npx vitest run tests/own.test.ts`
- `npm run test:engine`: rules engine against an independent reference implementation (about 30 s)
- `npm run wasm`: rebuild `src/engine/diufang.wasm`. Run it after any change in `engine/src`; the output is committed
- `npm run texts`: how far the languages in `src/texts/` are. After changing interface text, `npm run texts update`
- `npm run fonts`: re-subset the fonts. Run it after adding interface text, or new characters will fall back to a system font
- Every release requires `diufang.apk`, `diufang.html` and `diufang.dmg` together. Build the signed APK and notarized DMG first. Follow [Releasing](docs/development.md#releasing) and use `npm run release -- --publish` to verify all three on the draft before publication.
- `npm run mac`, `npm run ios`: the Apple apps, on a Mac with Xcode. [docs/apple.md](docs/apple.md) says who may publish them, and how
- `scripts/train-all.sh [scale]`: train every network, then pack them into `src/nets/`

[docs/development.md](docs/development.md#what-has-to-be-made-again-after-which-change) has a table of what has to be made again after which change.

## Conventions

- Rules live only in the Rust engine. The interface asks the engine what is legal; never re-implement rules in TypeScript.
- `Rule` field order is a wire format shared by `engine/src/rules.rs` (`from_bytes`) and `src/engine/rules.ts` (`encodeRule`). Change both, and the reference engine in `engine/tests/reference.rs`.
- A new rule option needs support in `tests/reference.rs`, so that the differential test keeps meaning something.
- Changing `Features::new` in `eval.rs` changes the weight layout and invalidates every trained network.
- After changing `pack` or `unpack` in `eval.rs`, run `npm run wasm` and `node scripts/pack-nets.mjs` and commit both results together.
- Once released, a rule set never changes under its `id`, and neither does the order in which the engine lists legal moves: stored games depend on both.
- In rule texts, say plainly which details are recorded and which are our own additions.
- Every string for people is written in Chinese and English: `L('中文', 'English')` or a `Text` with `tr()`. Terms follow `src/content/glossary.ts`.
- Other languages find their words by that pair, so it is always a whole sentence written out as it is, never a template or glued from parts. What changes in it is a value: `L('还有{n}步', '{n} to go', { n })`. `npm run texts` says where that is not so.
- Translating: read `src/texts/README.md` and nothing else. The files beside it are written by `npm run texts`, never by hand.
- Styles never ask for one language, only for `data-words='spaced'` or `'dense'`.
- No control may look like a browser default. Use what is in `src/ui/kit.tsx`.
- The oldest browsers supported are Chromium 86, Firefox 101 and Safari 15. No `:has()`, `:is()`, regex lookbehind, `findLast` or `structuredClone`.
- Runtime dependencies are three, preact and @preact/signals. Pictures and sounds are made by the code or by `scripts/`; nothing from third parties except the fonts.
- Tracked files hold no credentials, email addresses, paths of anybody's machine or identifiers of developer accounts. Commit with GitHub's noreply address. The issues are where people reach us.
- Documents describe the present. Those for players are in Chinese and English, those for developers in English.
- Reply to the owner in Chinese.
