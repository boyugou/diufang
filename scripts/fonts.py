#!/usr/bin/env python3
"""Subsets the open-source fonts to the characters the app actually uses.

Originals are fetched from the Google Fonts repository into .cache/fonts and are all
under the SIL Open Font License. Run again after adding interface text.
"""
import json, pathlib, urllib.request
from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache/fonts"
OUT = ROOT / "src/assets/fonts"
BASE = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
FONTS = {
    "display": ("zcoolxiaowei/ZCOOLXiaoWei-Regular.ttf", None, "all"),
    "sans": ("notosanssc/NotoSansSC%5Bwght%5D.ttf", (400, 700), "all"),
    "earth": ("mashanzheng/MaShanZheng-Regular.ttf", None, "丢方"),
}

# Six characters of XiaoWei need mending.
# 回 is a solid block: the hole of the frame runs the wrong way round, and the box inside
# has none. The numbers are the new holes.
FRAME, BOX = [(248, 92), (770, 92), (770, 686), (248, 686)], [(435, 293), (585, 293), (585, 518), (435, 518)]
# It writes 手, 千 and 于 with a flat top and no hook, and all three read as 干 at interface sizes:
# "先手" became "先干". These are put together from the strokes of its own 丢, 子 and 干.
SWEEP = "M800 730Q690 706 560 688Q414 672 320 664L130 660Q128 676 162 680Q358 706 534 736Q664 762 752 786L776 758Z"
HOOK = "M474 700H560V230Q560 60 554 44Q546 24 526 2Q506 -16 470 -30Q420 -46 330 -52Q318 -46 332 -38Q392 -18 428 8Q458 32 468 62Q474 90 474 230Z"
HAND = SWEEP + "M200 526H338H810V486H200Z" "M94 330H936V290H94Z" + HOOK
THOUSAND = SWEEP + "M104 440H926V400H104Z" "M474 700H560V226L558 34Q552 12 540 -3Q528 -18 510 -26Q502 -30 488 -30H474Z"
AT = "M222 722H784V684H222Z" "M86 486H936V446H86Z" + HOOK
# It writes 己 closed, which is the character 巳. This one is its own 已 with the first upright
# taken back to the middle, the way it writes the right half of 记.
SELF = """
M794 720V596Q794 470 790 457Q786 444 780 434Q774 426 766 418Q762 412 748 406Q736 400 722 400H710V436H282V260Q282 84 282 70L280 58H530L778 60L780 106Q782 152 784 162Q788 172 793 181Q798 190 806 198Q814 206 824 212Q834 216 850 218H866V-6H780V22H264L254 14Q246 4 234 -1Q222 -6 210 -6H196V476H710L708 578V682H176L178 718L432 720Q688 720 752 720Z
"""
# Standing alone, its 一 is a bare line and reads as a dash. Here it has the weight of a stroke,
# and an end where the brush was lifted.
ONE = """
M84 306Q80 338 92 368Q300 358 520 362Q700 364 792 370L858 410Q904 398 938 366Q944 334 934 306Q720 304 512 302Q280 300 84 306Z
"""


def hui(old, pen):
    rings = DecomposingRecordingPen(None)
    old.draw(rings, None)
    ring = []
    for op, args in rings.value:
        ring.append((op, args))
        if op == "closePath":
            if len(ring) > 6:  # the frame and the box; the third ring is the hole, drawn anew
                for o, a in ring:
                    getattr(pen, o)(*a)
            ring = []
    for hole in (FRAME, BOX):
        pen.moveTo(hole[0])
        for p in hole[1:]:
            pen.lineTo(p)
        pen.closePath()


# Its marks hang in the middle of their square, as they do in Taiwan, and the full stop is a filled
# dot. On the mainland they stand at the lower left and the full stop is a ring.
MARKS = {"，": -300, "；": -290, "：": -290, "！": -290, "？": -230}
STOP = "M262 62A92 92 0 0 1 78 62A92 92 0 0 1 262 62ZM132 62A38 40 0 0 0 208 62A38 40 0 0 0 132 62Z"


def shift(font, by):
    def draw(old, pen):
        strokes = DecomposingRecordingPen(font.getGlyphSet())
        old.draw(strokes, font["glyf"])
        strokes.replay(TransformPen(pen, (1, 0, 0, 1, by, 0)))

    return draw


def apostrophe(font):
    """Its ’ is as wide as a Chinese character, and tears English words apart. Here it is the comma, raised."""
    marks = font["glyf"]
    comma = font.getBestCmap()[ord(",")]
    marks[comma].recalcBounds(marks)
    capital = marks[font.getBestCmap()[ord("H")]]
    capital.recalcBounds(marks)
    up = capital.yMax - marks[comma].yMax

    def draw(old, pen):
        strokes = DecomposingRecordingPen(font.getGlyphSet())
        marks[comma].draw(strokes, marks)
        strokes.replay(TransformPen(pen, (1, 0, 0, 1, 0, up)))

    return draw, font["hmtx"][comma][0]


def narrow(font, chars):
    """Its other quotation marks are as wide, and keep that width: Chinese needs it. English asks for these with `proportional-width`."""
    names = font.getBestCmap()
    pairs = [(names[ord(c)], names[ord(c)] + ".narrow") for c in chars if ord(c) in names]
    font.setGlyphOrder(font.getGlyphOrder() + [new for _, new in pairs])
    for old, new in pairs:
        mark = font["glyf"][old]
        mark.recalcBounds(font["glyf"])
        pen = TTGlyphPen(None)
        shift(font, 60 - mark.xMin)(mark, pen)
        font["glyf"][new] = pen.glyph()
        font["hmtx"][new] = (mark.xMax - mark.xMin + 120, 60)
    addOpenTypeFeaturesFromString(font, "feature pwid {" + "".join(f"sub {old} by {new};" for old, new in pairs) + "} pwid;", ["GSUB"])


def mend(font, char, draw, width=None):
    glyph = font.getBestCmap().get(ord(char))
    if not glyph:
        return
    pen = TTGlyphPen(None)
    draw(font["glyf"][glyph], pen)
    new = pen.glyph()
    new.recalcBounds(font["glyf"])
    font["glyf"][glyph] = new
    font["hmtx"][glyph] = (width or font["hmtx"][glyph][0], new.xMin)


def cut(name, text, to, weights):
    """Writes one of the fonts with nothing but the characters of `text`."""
    path, _, _ = FONTS[name]
    src = CACHE / (name + ".ttf")
    if not src.exists():
        print("fetching", path)
        CACHE.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(BASE + path, src)
    # Without the time of day in it, the same characters give the same file.
    font = TTFont(src, recalcTimestamp=False)
    missing = [c for c in text if ord(c) not in font.getBestCmap()]
    opt = subset.Options(layout_features=["*"], hinting=False, desubroutinize=True, notdef_outline=True)
    opt.flavor = "woff2"
    s = subset.Subsetter(opt)
    s.populate(text=text)
    s.subset(font)
    if name == "display":
        for char, path in (("手", HAND), ("千", THOUSAND), ("于", AT), ("己", SELF), ("一", ONE)):
            mend(font, char, lambda old, pen: parse_path(path, pen))
        mend(font, "回", hui)
        mend(font, "。", lambda old, pen: parse_path(STOP, Cu2QuPen(pen, 1)))
        for char, by in MARKS.items():
            mend(font, char, shift(font, by))
        if "’" in text:
            mend(font, "’", *apostrophe(font))
        narrow(font, [c for c in "‘“”" if c in text])
    if weights:
        instancer.instantiateVariableFont(font, {"wght": weights}, inplace=True)
    subset.save_font(font, str(to), opt)
    print(f"{to.stem:14} {len(text)} characters, {to.stat().st_size // 1024} KB", "missing: " + "".join(missing) if missing else "")


if __name__ == "__main__":
    chars = set(map(chr, range(0x20, 0x7F))) | set("·—–…“”‘’、。，：；！？（）《》「」×→←↑↓°½№")
    for pat in ("src/**/*.ts", "src/**/*.tsx", "rules/*.json", "index.html"):
        for f in ROOT.glob(pat):
            chars |= {c for c in f.read_text("utf8") if ord(c) > 0x7F}
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (_, weights, want) in FONTS.items():
        cut(name, "".join(sorted(chars)) if want == "all" else want, OUT / f"{name}.woff2", weights)
