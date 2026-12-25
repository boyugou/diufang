"""Called by site/fonts.mjs: cuts the fonts named in site/fonts/fonts.json to the characters given there."""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
from fonts import FEATURES, FONTS, PHILOSOPHER, SCRIPTS, compose, cut, fit, instancer, keep, lend, narrow, original, save, wide

LIST = HERE / "fonts/fonts.json"


def own(script, face, text, to):
    """One of the two fonts that a script has for itself, made as the game has it. Returns what is in it, and what the original does not have."""
    *paths, alphabet = SCRIPTS[script]
    path = paths[face == "sans"]
    font = original(path)
    letters = {chr(c) for a, b in alphabet for c in range(a, b + 1)}
    if path == PHILOSOPHER:
        compose(font, letters)
    if script == "japanese" and face == "display":
        lend(font, text)
    # The whole alphabet, so that no other word ever needs new fonts.
    if not to.stem.endswith("rest"):
        text = "".join(sorted(set(text) | {c for c in letters if ord(c) in font.getBestCmap()}))
    missing, opt = keep(font, text, FEATURES)
    if marks := wide(font, "‘’“”"):
        narrow(font, marks)
    if face == "sans":
        instancer.instantiateVariableFont(font, {"wght": 400}, inplace=True)
    fit(font, path, original(FONTS[face], face))
    save(font, to, opt, text, missing)
    return "".join(c for c in text if c not in missing), set(missing)


files = json.loads(LIST.read_text("utf8"))
to = lambda file: HERE / f"fonts/{file}.woff2"
lent = {"display": set(), "sans": set()}
for file in files:
    script, *face = file.split("-")
    if script in SCRIPTS:
        files[file], missing = own(script, face[0], files[file], to(file))
        lent[face[0]] |= missing
for face, chars in lent.items():
    # A sign that a script does not have comes from where its Chinese words do.
    for file in files:
        if file.startswith(face):
            files[file] = "".join(c for c in files[file] if c not in chars)
    files[f"{face}-quoted"] = "".join(sorted({*files.get(f"{face}-quoted", ""), *chars}))
for file, chars in files.items():
    face = file.split("-")[0]
    if face in FONTS:
        # Of the text the site has a single weight, which is half the size.
        cut(face, chars, to(file), 400 if face == "sans" else None)
LIST.write_text(json.dumps(files, ensure_ascii=False, indent=1) + "\n", "utf8")
