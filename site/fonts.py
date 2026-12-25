"""Called by site/fonts.mjs: cuts the fonts named in site/fonts/fonts.json to the characters given there."""
import json, pathlib, sys, unicodedata
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
from fonts import FONTS, JOINED, PHILOSOPHER, SCRIPTS, WEIGHT, common, compose, cut, enter, features, fit, keep, lend, narrow, original, save, weigh, wide

LIST = HERE / "fonts/fonts.json"


def own(script, face, text, to):
    """One of the two fonts that a script has for itself, made as the game has it. Returns what is in it."""
    *paths, alphabet = SCRIPTS[script]
    path = paths[face == "sans"]
    font = original(path)
    letters = {chr(c) for a, b in alphabet for c in range(a, b + 1)}
    if path == PHILOSOPHER:
        compose(font, letters)
    if script == "japanese" and face == "display":
        lend(font, text)
    whole = set(text)
    # The whole alphabet, so that no other word ever needs new fonts.
    if not to.stem.endswith("rest"):
        whole |= {c for c in letters if ord(c) in font.getBestCmap()}
    if script in JOINED:
        whole = {c for c in whole if not common(c)}
        enter(font, "\u00a0", font.getBestCmap()[ord(" ")])
    text = "".join(sorted(whole))
    missing, opt = keep(font, text, features(script))
    if marks := wide(font, "‘’“”"):
        narrow(font, marks)
    # Of the text the site has a single weight, which is half the size.
    if face == "sans" or path in WEIGHT:
        weigh(font, WEIGHT.get(path, 400))
    fit(font, path, original(FONTS[face], face))
    save(font, to, opt, text, missing)
    return whole - set(missing)


files = json.loads(LIST.read_text("utf8"))
to = lambda file: HERE / f"fonts/{file}.woff2"
for file, wanted in list(files.items()):
    script, *face = file.split("-")
    if script not in SCRIPTS:
        continue
    there = own(script, face[0], wanted, to(file))
    files[file] = "".join(sorted(there))
    # What a script does not have comes from the first fonts: its signs from where they have their letters, and the rest from where they have its Chinese words.
    for c in set(wanted) - there:
        chinese = unicodedata.category(c) == "Lo"
        first = f"{face[0]}-{'quoted' if chinese else 'letters'}"
        if chinese:
            for part in ("front", "rest"):
                files[f"{face[0]}-{part}"] = files.get(f"{face[0]}-{part}", "").replace(c, "")
        files[first] = "".join(sorted({*files.get(first, ""), c}))
for file, chars in files.items():
    face = file.split("-")[0]
    if face in FONTS:
        cut(face, chars, to(file), 400 if face == "sans" else None)
        there = TTFont(to(file)).getBestCmap()
        files[file] = "".join(c for c in chars if ord(c) in there)
LIST.write_text(json.dumps(files, ensure_ascii=False, indent=1) + "\n", "utf8")
