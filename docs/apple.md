# Mac, iPad, iPhone and Apple Vision Pro

The Swift app runs the bundled game locally. On Apple Vision Pro it also draws a playable board in a RealityKit volume. This page is for people who change it, and for the owner, who alone can publish it.

The [Mac download](https://github.com/boyugou/diufang/releases/latest/download/diufang.dmg) is signed and notarized. The Mac App Store, iOS and visionOS share one App Store Connect record with separate signed builds.

- [Build it](#build-it)
- [How it works](#how-it-works)
- [What may go to other people](#what-may-go-to-other-people)
- [What only the owner can do](#what-only-the-owner-can-do): [once](#once), [a version for the Mac](#a-version-for-the-mac), [App Store](#app-store), [Native visionOS release](#native-visionos-release), [countries](#countries)
- [What can never change](#what-can-never-change)
- [What has been tried, and what has not](#what-has-been-tried-and-what-has-not)

## Build it

It takes a Mac, [Node](https://nodejs.org) 22 or later, and Xcode 26 or later from the App Store. Open Xcode once and install the platform and simulator runtime for iOS or visionOS as needed. No account is needed.

```bash
npm install
npm run mac
npm run ios
npm run vision
```

| Command | What comes out |
|---|---|
| `npm run mac` | `apple/build/diufang-<version>-unsigned.dmg`, for Apple silicon and Intel, in a minute and a half. It is for this Mac only |
| `npm run mas` | a sandboxed `apple/build/diufang-<version>.pkg` for App Store Connect. Requires a team |
| `npm run vision` | `apple/build/vision-simulator/Diufang.app` and, with signing configured, `apple/build/diufang-<version>-vision.ipa` |
| `npm run ios` | `apple/build/simulator/Diufang.app`, in less than a minute. Drag it onto the window of a simulator |

`scripts/apple.mjs` does the work and says what is missing. The version comes from `package.json`, the build number is the time. With the [variables of a developer account](#once) in the environment, the same commands make what can be published.

To work in Xcode, run one of them first: they put the web version and the version number into `apple/build/`, where the project looks for them. Then open `apple/Diufang.xcodeproj`. Do not choose a team under Signing & Capabilities. Xcode would write it into the project file, which everybody can read; the environment is the place for it.

## How it works

The page owns the rules, input, game history and settings on every platform. The native shell connects it to the device.

| File | What is in it |
|---|---|
| `apple/App/Game.swift` | the page and all about it that is the same on the four systems: what it asks for, links, the camera, the end of its process |
| `apple/App/Vision.swift`, `apple/App/Tabletop.swift` | the volume, glass controls, wood grain, stones, hover targets and movement |
| `src/ui/spatial.ts` | projects one match into immutable turns and routes spatial input through the existing table |
| `apple/App/Mac.swift` | the window and the menu bar of a Mac, its panels for saving |
| `apple/App/Phone.swift` | the screen of a phone or the window on an iPad: status bar, keyboard, swipe back, share sheet, photos |
| `apple/App/Files.swift` | gives the page its files, at `diufang://localhost/` |
| `apple/App/Store.swift` | keeps the games and the settings |
| `apple/App/bridge.js` | the page's end of the line. It runs before the page and gives it `window.phone`, as the Android app does |
| `apple/Diufang.xcconfig` | all settings that are not code: the id, the oldest systems |
| `apple/About/` | what the systems are told about the app, and the permissions of the two Mac editions |
| `scripts/apple.mjs`, `scripts/dmg.mjs` | the build, and the window in which a Mac shows the downloaded app |
| `apple/store/`, `scripts/store.mjs` | texts and pictures for the App Store |

- **The page has a scheme of its own.** Four ways to load it were measured on iOS 26.5 and macOS 26.5: a scheme, a scheme with another host, an invented https address, and a file. WebKit trusts all four, so the clipboard, the camera, workers, WebAssembly and WebRTC work in each. Only the scheme also lets the page fetch its own files and load again, which it has to when the system has ended its process. By WebKit's source this holds for Safari 15 as well; it has not been run there.
- **The app keeps the games, not WebKit.** The page writes into `localStorage` as in every browser. WebKit may clear that, writes it half a second late and does not always put it into backups. So the page's writes also go to the app, into `games.json` in its Application Support folder, and a page that loads is given what stands there. The direct Mac download uses `~/Library/Application Support/com.boyugou.diufang/`. The Mac App Store edition uses Application Support inside its sandbox. Export first with Settings → Move to another device when switching editions. It stays there when the app is thrown away; on an iPhone it goes with the app.
- **What the page can ask for** is `Phone` in `src/android.ts`. Whatever is added there has to be answered by both apps: in `android/java/Main.java`, and in `bridge.js` and `Game.swift`.
- **Two sources of language.** The menu bar of a Mac follows the language chosen in the game, and has English for every language but Chinese. The name under the icon and the sentences with which the system asks for the camera follow the system. They come in every language of the game, one folder for each (`zh-Hans.lproj`, `en.lproj` and so on), and `npm run texts update` writes them from `src/content/phone.ts` and its translations.
- **When the system has closed the app** because it needed the memory, the app opens on the same page again, with the way back. After somebody has swiped it away it begins at the title. No move is lost either way.
- **Windows on an iPad** have three buttons at the top left since iPadOS 26. The ordinary safe area does not count them, so `Phone.swift` finds out whether they are there and has the page begin below them.
- **Nothing comes from outside.** A policy in `Files.swift` keeps the page from loading anything that is not in the app, and links open in the browser. Two devices that play together still connect directly.
- **The app does not look for new versions.** Whoever has it from a download finds the next one in the same place; the App Store does it by itself.
- **The pictures** come from `npm run icons`: the two layers of the icon, which Xcode turns into the shape each system wants, the launch picture, and the ground of the downloaded window. How that window looks is written into a `.DS_Store` by `scripts/dmg.mjs`, byte by byte. Otherwise only the Finder could write it, steered by a script on a Mac with somebody in front of it.

### Spatial board

The visionOS 2 or later build uses the existing project and Swift language mode to share its WebKit shell, saved games and bundled Rust engine. It needs no hand tracking permission or room scan. The system handles targeting. One volume holds one live page and an optional RealityKit board. A second rules engine or a second copy of the match would allow undo, captures and the computer opponent to drift out of sync.

Start an untimed game against the computer or a local player. Pinch an intersection to play. For a move, pick a stone first. The table may ask for a second pinch on the largest boards. Lay the board flat and move the volume down to look at it from above, or tilt it toward you. Flat board restores the full game controls, such as the top-right menu. Spatial board brings the same position back. VoiceOver uses the flat grid of labelled controls. The clock, remote play, spectators, lessons, puzzles and reviews keep their existing panels.

Only this target enables the spatial bridge. A turn carries a revision, occupied points, legal targets from the engine and the same prompts as the flat game. A gesture includes the revision it saw. The page discards old gestures, including those from a closed game. No change to saved games or the engine wire format is needed.

## What may go to other people

**No direct Mac download is published unless it is signed with a Developer ID, checked by Apple (“notarized”) and carries the proof with it (“stapled”).** A Mac refuses any other app that was downloaded, and the only way around it leads through the system settings. Nobody should have to be told that way. The scripts hold to this:

- Without the variables below, `npm run mac` makes a file that says `unsigned` in its name.
- With them it signs the app, has Apple check it, staples the answer to it, and does the same once more with the image it goes into. Then it asks macOS itself whether it would open both. Only what has passed all of this is called `diufang-<version>.dmg`.
- `npm run release` takes only that file, and asks macOS again.

Use App Store Connect for the iOS and visionOS packages. Never attach them to a public release.

## What only the owner can do

What Apple asks for was read on its pages in December 2026. Look again before you act on it: they change.

### Once

1. **Be a member of the [Apple Developer Program](https://developer.apple.com/support/enrollment/)**, for 99 US dollars a year. Whoever joins as a person appears in the App Store under the legal name, and it can be read in the signature of a Mac app. When Apple's tools speak of a missing agreement, only the Account Holder can accept it: App Store Connect › Business.
2. **Make a key for the scripts.** App Store Connect › Users and Access › Integrations › App Store Connect API › Team Keys › +. With the role Admin it can do everything below; for the Mac alone, Developer is enough. An individual key will not do: [it can neither sign nor use the notary](https://developer.apple.com/documentation/appstoreconnectapi/creating-api-keys-for-app-store-connect-api). The file can be downloaded a single time. Put it outside every repository, for example into `~/.appstoreconnect/private_keys/`, where Apple's tools look for it.
3. **Make a certificate for the Mac.** Xcode › Settings › Accounts › your team › Manage Certificates › + › Developer ID Application. [Only the Account Holder can](https://developer.apple.com/help/account/create-certificates/create-developer-id-certificates). Its private half exists on this Mac alone, so control-click it there, export it with a password, and keep both where you keep the Android key. What was signed goes on working when the certificate or the membership runs out, but not when the certificate is revoked. Xcode manages App Store signing separately.
4. **Give the notary its login**, under a name of your choice. The command asks Apple whether the key is good and puts it into the keychain:

   ```bash
   xcrun notarytool store-credentials <name> --key "$ASC_KEY_PATH" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID"
   ```

5. **Write the variables down**, in a file outside the repository that only you can read, one `NAME="value"` to a line:

   | Variable | What it holds | For |
   |---|---|---|
   | `DEVELOPER_ID_IDENTITY` | the certificate from step 3, by its full name in the keychain, which begins with `Developer ID Application:` | Mac |
   | `NOTARY_PROFILE` | the name from step 4 | Mac |
   | `APPLE_TEAM_ID` | the ten letters and digits under Membership at developer.apple.com | iPhone and iPad |
   | `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` | the key from step 2: its id and the id of its issuer, both on the page where it was made, and where its file is | iPhone and iPad; Mac, if there is no `NOTARY_PROFILE` |

   The scripts read them from the environment. They never print what a variable holds: where one of Apple's tools does, its name stands there instead. The team is written into `apple/build/`, which git ignores, and nothing else is written anywhere. This loads the file for one command and forgets it afterwards:

   ```bash
   (set -a; . ~/.config/diufang/apple.env; npm run mac)
   ```

### A version for the Mac

1. Run `npm run mac` with the variables, as above. The first time, macOS asks whether `codesign` may use the key: “Always Allow”. The notary looks at two files, mostly for a few minutes each. If it refuses, its reasons are printed and no file is left that looks finished.
2. Look at what no script can see. Send the image to another Mac, for example by AirDrop, so that it carries the mark of a download. Open it: the window shows the app, an arrow and the folder. Drag the app over, open it there, and macOS [asks once](https://support.apple.com/102445) whether you want to open something from the internet. If it says that Apple could not check the app, stop. Play a few moves, quit, open again: they are still there.
3. Go on with [Releasing](development.md#releasing): `npm run release` requires the HTML file, signed APK and notarized DMG together. It checks the image and the app inside it.
4. Check the public download against the local SHA-256. The site and both READMEs link to the latest release. Update the version and SHA-256 in `Casks/diufang.rb` in the public Homebrew tap and verify its install job.

### App Store

iOS and macOS went directly to App Review on 24 December 2026 (Pacific time). Do not distribute builds to TestFlight groups. The primary language is US English, with Simplified Chinese and the same bundle ID on both platforms. Ship the native Mac binary on Macs and the native visionOS binary on Apple Vision Pro. Leave iPad compatibility distribution off for Mac and Vision Pro.

1. Run `npm run ios` and `npm run mas` in sequence with the account environment. They share a work directory. The latter archives with `About/Store.entitlements` for the sandbox, camera, player-selected files and two-way network play. The direct build keeps `About/Mac.entitlements`. Never attach the store package to a public release.
2. Verify both exported signatures, the app identifiers, privacy manifests, encryption flags and the Mac sandbox. Validate each file with `xcrun altool --validate-app`, then use `xcrun altool --upload-package` with the same key. Check for `VALID` and select the correct build under each platform.
3. For an editable version on each platform, set the four private review contact variables `REVIEW_FIRSTNAME`, `REVIEW_LASTNAME`, `REVIEW_EMAIL` and `REVIEW_PHONE`. Run `uv run --with 'pyjwt[crypto]' python scripts/listing.py` to apply the text in [apple/store](../apple/store), categories, URLs, review details and release after approval. This does not submit anything.
4. Run `npx playwright-core install webkit`, then `node scripts/store.mjs`. The iPhone 17 Pro and 13-inch iPad Pro screenshots use disposable simulators. Set `STORE_RUNTIME=com.apple.CoreSimulator.SimRuntime.iOS-26-5` to reproduce the first set. The Mac gallery renders the archived web assets and native bridge in an isolated WebKit viewport at 1440 × 900 points, double scale. It models full screen and stubs native messages. It does not test the system dialogs.
5. Inspect all five scenes for each device and language. The first shows a completed square and the opponent’s stones that can be taken. The others show a puzzle, lamplight, a lesson and the turning point in a replay. Run `uv run --with 'pyjwt[crypto]' python scripts/store_media.py` to upload and verify order, checksums and processing. A changed gallery requires reviewing the old assets in App Store Connect first.
6. Recheck age rating, privacy, rights, pricing and territories. The initial listing is free, Games → Board and Strategy. Messaging covers preset phrases in private matches. There are no accounts, ads, analytics or public chat. The optional public STUN lookup is described in [PRIVACY.md](../PRIVACY.md). Reassess data collection if any service starts retaining player data. The app credits its MIT and OFL dependencies and cites short quotations in the historical commentary. Third-party content is declared.
7. Submit each platform for App Review, verify each state, then check the public listing after approval before linking to it in the player documentation.

### Native visionOS release

1. Run `npm run vision` with the private account environment. Inspect the signed arm64 IPA, device family 7, spatial icon and privacy manifest. Validate and upload it separately from the iOS IPA.
2. For the editable visionOS version, run `uv run --with 'pyjwt[crypto]' python scripts/listing.py vision` with the review contact variables above. This uses [the spatial listing](../apple/store/vision.md) without changing any other platform.
3. Run `STORE_RUNTIME=com.apple.CoreSimulator.SimRuntime.xrOS-27-0 node scripts/store.mjs vision`. Check that both languages fit and that the square shows the capture prompt, the complete board and the controls. The 3840 × 2160 captures come from a disposable Apple Vision Pro simulator. Only the simulator copy has the saved position and test inputs.
4. Run `uv run --with 'pyjwt[crypto]' python scripts/store_media.py vision`. Select the validated visionOS build, verify the existing privacy, rights, price and regions, and submit its own review item. Verify the resulting state.

### Countries

- **Mainland China** has to stay switched off. [Apple asks](https://developer.apple.com/help/app-store-connect/reference/app-information) every game there for an approval number (版号) from the National Press and Publication Administration, with the letter that grants it and a business licence, and some apps for an ICP filing (备案) besides. It names no exception for games that cost nothing. So the App Store does not reach most of the people this game is made for, unless their Apple account belongs to another country. The web version on the home screen reaches all of them.
- **Vietnam** also licenses games, and stays switched off for the same reason.
- Korea asks for a rating number only where there is gambling and the like.

## What can never change

Once a version is out, these stay as they are, or the games stay behind in the old app:

- the id, `com.boyugou.diufang`, in `apple/Diufang.xcconfig`;
- the file `games.json` and what its entries are called, `diufang.` and what `src/game/store.ts` puts behind it.

Unlike on Android, a new certificate is no trouble as long as the team is the same.

## What has been tried, and what has not

All of it on one Mac, with simulated touch and mouse.

| Where | What |
|---|---|
| macOS 26.5, Apple silicon | a whole game, with the app ended by force in the middle; saving and opening files, clipboard, menus in both languages, five sizes of the window, closing and opening it, quitting |
| iPhone 17 Pro in the simulator, iOS 26.5 | the same whole game; every page in both languages, upright and on its side; a new version over an old one; each of the two stores wiped; the process of the page ended; the app ended in the background and opened again; share sheet, files, photos allowed and refused, copy and paste, also from Safari, links, swipe, keyboard, the picture of the camera; all games moved out and into an empty app, as a file and as a text; three of the ten places, each with another set and another language; on an iPhone 17 the status bar over the three dark ones |
| iPad Pro 11-inch in the simulator, iPadOS 26.5 | the same whole game; four ways up; windows from 375 × 486 points to the whole screen; share sheet, swipe, keyboard; a game against the iPhone, connected directly |
| iPhone 17 Pro in the simulator, iOS 27.0 | clean install and startup through the full main menu |
| Apple Vision Pro simulator, visionOS 27.0 | the native volume displayed a seven-line match, including a move, a capture and the computer’s reply. The simulator test drove the input bridge. Switching views retained the game. Physical gaze, hand input and device performance remain untested. |

Version 1.1.0 was signed with Xcode 27.3. The iOS and Mac packages passed Apple validation and were submitted for review. The direct app and disk image passed notarization, stapling and Gatekeeper checks.

Never tried:

- **Any real iPhone or iPad, and any other Mac.** The camera has only shown the test picture of the simulator and never read a code, and nobody has heard what the silent switch does.
- **Other systems**: macOS 27 and everything before 26. The app is built for macOS 12 and iOS 15 and later, and for Intel, but has not run there.
- The window of the image in the Finder, and the full screen of a Mac.
- A keyboard or a trackpad on an iPad. The simulator passes on neither.

One flaw is known: when the process of the page ends on a Mac, the window is white for about a sixth of a second.
