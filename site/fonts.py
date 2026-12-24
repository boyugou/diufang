"""Called by site/fonts.mjs: cuts the fonts named in site/fonts/fonts.json to the characters given there."""
import json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
from fonts import cut

for file, chars in json.loads((HERE / "fonts/fonts.json").read_text("utf8")).items():
    face = file.split("-")[0]
    # Of the text the site has a single weight, which is half the size.
    cut(face, chars, HERE / f"fonts/{file}.woff2", 400 if face == "sans" else None)
