"""Called by site/fonts.mjs: cuts the fonts named in site/fonts/fonts.json to the characters given there."""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
from fonts import FEATURES, FONTS, SCRIPTS, cut, fit, instancer, keep, original, save


def own(script, face, text, to):
    """One of the two fonts that a script has for itself, made as the game has it."""
    path = SCRIPTS[script][face == "sans"]
    font = original(path)
    missing, opt = keep(font, text, FEATURES)
    if face == "sans":
        instancer.instantiateVariableFont(font, {"wght": 400}, inplace=True)
    fit(font, path, original(FONTS[face], face))
    save(font, to, opt, text, missing)


for file, chars in json.loads((HERE / "fonts/fonts.json").read_text("utf8")).items():
    first, *second = file.split("-")
    to = HERE / f"fonts/{file}.woff2"
    # Of the text the site has a single weight, which is half the size.
    if first in SCRIPTS:
        own(first, "sans" if second == ["sans"] else "display", chars, to)
    else:
        cut(first, chars, to, 400 if first == "sans" else None)
