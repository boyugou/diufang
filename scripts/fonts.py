#!/usr/bin/env python3
"""Subsets the open-source fonts to the characters the app actually uses.

Originals are fetched from the Google Fonts repository into .cache/fonts and are all
under the SIL Open Font License. Run again after adding interface text, a translation or a language.
"""
import json, pathlib, re, string, subprocess, unicodedata, urllib.request
from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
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
    "display": "zcoolxiaowei/ZCOOLXiaoWei-Regular.ttf",
    "sans": "notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "earth": "mashanzheng/MaShanZheng-Regular.ttf",
}
# These have the letters of Chinese and English. Every other script has a pair of its own with the same character, by
# which a whole word is always in one hand: "latin-display.woff2" and so on, see src/speak.ts. The letters a to z of
# XiaoWei were taken from Philosopher, and those of Noto Sans from Source Sans, which is drawn smaller there.
PHILOSOPHER, SOURCE = "philosopher/Philosopher-Regular.ttf", "sourcesans3/SourceSans3%5Bwght%5D.ttf"
ARIMA, MIRZA, ECZAR, THASADITH = "arima/Arima%5Bwght%5D.ttf", "mirza/Mirza-Regular.ttf", "eczar/Eczar%5Bwght%5D.ttf", "thasadith/Thasadith-Bold.ttf"
NOTO_ARABIC = "notosansarabic/NotoSansArabic%5Bwdth,wght%5D.ttf"
SCRIPTS = {
    "latin": (PHILOSOPHER, SOURCE, [(0xA1, 0x17F), (0x218, 0x21B), (0x2BB, 0x2BC)]),
    "vietnamese": (PHILOSOPHER, SOURCE, [(0xA1, 0x17F), (0x1A0, 0x1B0), (0x1EA0, 0x1EF9)]),
    # Russian, Ukrainian, Kazakh, Kyrgyz and Mongolian, and what a name may have in Dungan.
    "cyrillic": (PHILOSOPHER, SOURCE, [(0x2BC, 0x2BC), (0x401, 0x45F), (0x490, 0x493), (0x496, 0x497), (0x49A, 0x49B), (0x4A2, 0x4A3), (0x4AE, 0x4B1), (0x4BA, 0x4BB), (0x4D8, 0x4D9), (0x4E8, 0x4E9)]),
    "greek": (ARIMA, SOURCE, [(0x386, 0x3CE)]),
    # The letters of Arabic with its marks, and those with which it writes p, ch, v and g in the names of others.
    "arabic": (MIRZA, NOTO_ARABIC, [(0x60C, 0x60C), (0x61B, 0x61B), (0x61F, 0x61F), (0x621, 0x63A), (0x640, 0x652), (0x670, 0x670), (0x67E, 0x67E), (0x686, 0x686), (0x6A4, 0x6A4), (0x6AF, 0x6AF)]),
    "devanagari": (ECZAR, "notosansdevanagari/NotoSansDevanagari%5Bwdth,wght%5D.ttf", [(0x901, 0x903), (0x905, 0x90B), (0x90D, 0x90D), (0x90F, 0x911), (0x913, 0x928), (0x92A, 0x930), (0x932, 0x933), (0x935, 0x939), (0x93C, 0x945), (0x947, 0x949), (0x94B, 0x94D), (0x958, 0x95E), (0x964, 0x965), (0x970, 0x970)]),
    "thai": (THASADITH, "notosansthailooped/NotoSansThaiLooped%5Bwdth,wght%5D.ttf", [(0xE01, 0xE3A), (0xE40, 0xE4E)]),
    "japanese": ("kaiseitokumin/KaiseiTokumin-Regular.ttf", "notosansjp/NotoSansJP%5Bwght%5D.ttf", [(0x3041, 0x3096), (0x30A1, 0x30FC)]),
    "korean": ("songmyung/SongMyung-Regular.ttf", "notosanskr/NotoSansKR%5Bwght%5D.ttf", []),
    "traditional": ("lxgwwenkaitc/LXGWWenKaiTC-Regular.ttf", "notosanstc/NotoSansTC%5Bwght%5D.ttf", []),
}
# Fonts are drawn in sizes of their own. These bring their small letters to the height of the others.
LARGER = {SOURCE: 1.117, ARIMA: 0.91, MIRZA: 1.2, NOTO_ARABIC: 1.08, THASADITH: 0.96}
# Where a large font comes in all weights: the one whose strokes are as thick as those of XiaoWei and Philosopher.
WEIGHT = {ARIMA: 540, ECZAR: 400}
# With so many characters a second weight would add more than a hundred KB, for nothing but a few small headings.
ONE_WEIGHT = ("japanese", "korean", "traditional")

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


def original(path, name=None):
    """A font as its makers publish it."""
    src = CACHE / f"{name or path.split('/')[0]}.ttf"
    if not src.exists():
        print("fetching", path)
        CACHE.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(BASE + path, src)
    # Without the time of day in it, the same characters give the same file.
    return TTFont(src, recalcTimestamp=False)


def dots(font):
    """The sign of the menu of Chrome, ⋮, which none of these fonts has: three full stops, one above the other."""
    there = font.getBestCmap()
    if ord("⋮") in there:
        return
    pen, up = TTGlyphPen(font.getGlyphSet()), round(font["head"].unitsPerEm * 0.29)
    for i in range(3):
        pen.addComponent(there[ord(".")], (1, 0, 0, 1, 0, i * up))
    font.setGlyphOrder([*font.getGlyphOrder(), "dots"])
    font["glyf"]["dots"] = pen.glyph()
    for table in ("hmtx", "vmtx"):
        if table in font:
            font[table]["dots"] = font[table][there[ord(".")]]
    if "gvar" in font:
        # It grows bolder with the full stops that it is made of. The widths of all weights are in here, too.
        font["gvar"].variations["dots"] = []
        for table in ("HVAR", "VVAR"):
            if table in font:
                del font[table]
    enter(font, "⋮", "dots")


def keep(font, text, features):
    """Throws away everything but the characters of `text`. Returns those that are not there, and how to save the rest."""
    if "⋮" in text:
        dots(font)
    missing = "".join(c for c in text if ord(c) not in font.getBestCmap())
    opt = subset.Options(layout_features=features, hinting=False, desubroutinize=True, notdef_outline=True)
    opt.flavor = "woff2"
    s = subset.Subsetter(opt)
    s.populate(text=text)
    s.subset(font)
    return missing, opt


def save(font, to, opt, text, missing):
    subset.save_font(font, str(to), opt)
    print(f"{to.stem:20} {len(text)} characters, {to.stat().st_size // 1024} KB", f"missing: {missing}" if missing else "")


# These bring hundreds of other shapes for the same characters, and no style asks for them: every way to write one, Latin
# letters half as wide as Chinese ones or just as wide, and words that become a single sign.
UNUSED = {"aalt", "dlig", "fwid", "hwid"}


def cut(name, text, to, weights):
    """Writes one of the fonts with nothing but the characters of `text`."""
    font = original(FONTS[name], name)
    every = {r.FeatureTag for t in ("GSUB", "GPOS") if t in font for r in font[t].table.FeatureList.FeatureRecord}
    missing, opt = keep(font, text, sorted(every - UNUSED))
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
    save(font, to, opt, text, missing)


# Philosopher has no letters of its own for Polish, Czech, Hungarian, Romanian, Lithuanian, Latvian and Esperanto, but
# all their accents, apart from the hook below ą and the bar through ł.
HOOK_BELOW = "M-12 12L30 6C-18 -26 -48 -62 -48 -98C-48 -126 -28 -143 4 -143C20 -143 34 -138 50 -128L62 -160C40 -176 14 -186 -16 -186C-64 -186 -96 -158 -96 -112C-96 -66 -62 -22 -12 12Z"
AT_FOOT = {"a": 396, "e": 330, "i": 150, "u": 440, "A": 630, "E": 440, "I": 200, "U": 330}
BARS = {"ł": ("l", "M6 236V286L224 432V382Z"), "Ł": ("L", "M6 216V268L322 448V396Z")}
# The caron of these is an apostrophe beside them: how far to the right, and how much wider they are.
BESIDE = {"ď": (440, 74), "ť": (290, 70), "ľ": (172, 78), "Ľ": (290, 0)}
# In Uzbek and Ukrainian these two are letters, and look like the quotation marks.
ALIKE = {"ʻ": "‘", "ʼ": "’"}


def compose(font, text):
    """Puts letters together that the font does not have, from its letters and its accents."""
    there, glyphs, widths = font.getBestCmap(), font.getGlyphSet(), font["hmtx"]
    middle = {}
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for s in lookup.SubTable if lookup.LookupType == 4 else ():
            middle.update((g, m.MarkAnchor.XCoordinate) for g, m in zip(s.MarkCoverage.glyphs, s.MarkArray.MarkRecord))
    for c in text:
        base, *marks = BARS[c][0] if c in BARS else unicodedata.normalize("NFD", c)
        if ord(c) not in there and c in ALIKE:
            enter(font, c, there[ord(ALIKE[c])])
        if ord(c) in there or ord(base) not in there or len(marks) > 1 or not (marks or c in BARS):
            continue
        name, width = there[ord(base)], widths[there[ord(base)]][0]
        pen, strokes = TTGlyphPen(None), DecomposingRecordingPen(glyphs)
        glyphs[name].draw(strokes)

        def add(what, x, y, k=1):
            mark = DecomposingRecordingPen(glyphs)
            glyphs[what].draw(mark)
            mark.replay(TransformPen(pen, (k, 0, 0, k, x, y)))

        # A letter of x-height or one that is higher, and all marks sit on the same line.
        up = 190 if base.isupper() or base in "dhklt" else 0
        mark = marks[0] if marks else ""
        if base in "ij" and mark != "\u0328":
            dot = next(i for i, (op, _) in enumerate(strokes.value) if op == "closePath")
            strokes.value = strokes.value[dot + 1 :]
        strokes.replay(pen)
        if c in BARS:
            parse_path(BARS[c][1], pen)
        elif mark == "\u0328":
            parse_path(HOOK_BELOW, Cu2QuPen(TransformPen(pen, (1, 0, 0, 1, AT_FOOT[base], -10 if base == "U" else 0)), 1))
        elif c in BESIDE:
            x, more = BESIDE[c]
            add(there[ord("’")], x, 120, 0.8)
            width += more
        elif c == "ģ":
            add(there[ord("‘")], width / 2 - 90, 185, 0.8)
        elif mark == "\u0307":
            add("dotbelowcomb", width / 2 - middle["dotbelowcomb"], 692 + up)
        elif mark in "\u0326\u0327":
            add("uni0326", width / 2 - middle["uni0326"], 0)
        else:
            accent = there[ord(mark)]
            add(accent, width / 2 - middle[accent], up - 10)
        new = f"uni{ord(c):04X}"
        font.setGlyphOrder([*font.getGlyphOrder(), new])
        font["glyf"][new] = pen.glyph()
        font["glyf"][new].recalcBounds(font["glyf"])
        widths[new] = (width, font["glyf"][new].xMin)
        enter(font, c, new)


def enter(font, c, glyph):
    """From now on the font draws a character with this glyph."""
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ord(c)] = glyph


def lend(font, text):
    """Characters that a large font does not have, from the Chinese one and in the size of its own: 丢 and 掐 in Japanese."""
    other = original(FONTS["display"], "display")
    here, there, glyphs = font.getBestCmap(), other.getBestCmap(), other.getGlyphSet()
    # Both have this one, so it says how large the characters of each are, and where they stand.
    own, theirs = here[ord("方")], middle(other, there[ord("方")])
    x, y, high = middle(font, own)
    k = high / theirs[2]
    for c in text:
        if ord(c) in here or ord(c) not in there or unicodedata.category(c) != "Lo":
            continue
        pen = TTGlyphPen(None)
        glyphs[there[ord(c)]].draw(TransformPen(pen, (k, 0, 0, k, x - k * theirs[0], y - k * theirs[1])))
        new, glyph = f"uni{ord(c):04X}", pen.glyph()
        glyph.recalcBounds(font["glyf"])
        font.setGlyphOrder([*font.getGlyphOrder(), new])
        font["glyf"][new] = glyph
        font["hmtx"][new] = (font["hmtx"][own][0], glyph.xMin)
        if "vmtx" in font:
            height, top = font["vmtx"][own]
            font["vmtx"][new] = (height, top + font["glyf"][own].yMax - glyph.yMax)
        enter(font, c, new)


def middle(font, name):
    """The middle of a character, and how high it is."""
    glyph = font["glyf"][name]
    glyph.recalcBounds(font["glyf"])
    return (glyph.xMin + glyph.xMax) / 2, (glyph.yMin + glyph.yMax) / 2, glyph.yMax - glyph.yMin


def fit(font, path, model):
    """Letters as large as those of `model`, on lines of the same height, so that nothing moves when the language changes."""
    size = font["head"].unitsPerEm = round(font["head"].unitsPerEm / LARGER.get(path, 1))
    k = size / model["head"].unitsPerEm
    for table, values in (("hhea", "ascent descent lineGap"), ("OS/2", "sTypoAscender sTypoDescender sTypoLineGap usWinAscent usWinDescent")):
        for v in values.split():
            setattr(font[table], v, round(getattr(model[table], v) * k))
    font["OS/2"].fsSelection = font["OS/2"].fsSelection & ~128 | model["OS/2"].fsSelection & 128
    if "MVAR" in font:
        del font["MVAR"]
    # The name of the original is reserved for the original.
    for record in font["name"].names:
        if "Source" in record.toUnicode() and record.nameID:
            record.string = record.toUnicode().replace("Source Sans 3", "Diufang Sans").replace("SourceSans3", "DiufangSans")


# Kerning, accents, the shapes of one country, words in columns, and figures of one width.
FEATURES = ["kern", "mark", "mkmk", "ccmp", "locl", "vert", "vrt2", "tnum", "pwid"]
# In these a letter looks different beside another one, joins it, melts into it or stands above it, and a font without
# its rules for that writes something that nobody can read.
JOINED = ("arabic", "devanagari", "thai")
JOINING = """
    init medi fina isol rlig rtlm curs
    nukt akhn rphf rkrf pref blwf half pstf vatu cjct pres abvs blws psts haln abvm blwm
    dist calt clig liga rclt rvrn
""".split()


def common(c):
    """Latin letters and figures. Those three leave them to the first fonts, so that Diufang and every number look as they do everywhere else."""
    return c in string.digits or unicodedata.name(c, "").startswith("LATIN ")


def features(script):
    """What a font of this script needs of its rules."""
    return FEATURES + JOINING if script in JOINED else FEATURES


def weigh(font, weight):
    """Leaves a font a single weight or a range of them, and its usual width."""
    usual = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
    instancer.instantiateVariableFont(font, {**usual, "wght": weight}, inplace=True)


def wide(font, chars):
    """Which of these it draws as wide as a Chinese character, with nothing narrower to take in their place."""
    names, em = font.getBestCmap(), font["head"].unitsPerEm
    gsub = font["GSUB"].table if "GSUB" in font else None
    other = {
        old
        for f in (gsub.FeatureList.FeatureRecord if gsub and gsub.FeatureList else ())
        if f.FeatureTag == "pwid"
        for i in f.Feature.LookupListIndex
        for s in gsub.LookupList.Lookup[i].SubTable
        for old in getattr(getattr(s, "ExtSubTable", s), "mapping", {})
    }
    return [c for c in chars if ord(c) in names and names[ord(c)] not in other and font["hmtx"][names[ord(c)]][0] > 0.8 * em]


def letters(script, text, sounds):
    """Writes the two fonts of a script. The larger one is never used for the sound of a word."""
    *paths, alphabet = SCRIPTS[script]
    for face, path in zip(("display", "sans"), paths):
        font = original(path)
        if path == PHILOSOPHER:
            compose(font, {chr(c) for a, b in alphabet for c in range(a, b + 1)})
        if script == "japanese" and face == "display":
            lend(font, text)
        there = font.getBestCmap()
        whole = set(text) | {chr(c) for a, b in alphabet for c in range(a, b + 1) if c in there} | (sounds if face == "sans" else set())
        if script in JOINED:
            whole = {c for c in whole if not common(c)}
            enter(font, "\u00a0", there[ord(" ")])
        whole = "".join(sorted(whole))
        missing, opt = keep(font, whole, features(script))
        if marks := wide(font, "‘’“”"):
            narrow(font, marks)
        if face == "sans":
            weigh(font, 400 if script in ONE_WEIGHT else (400, 700))
        elif path in WEIGHT:
            weigh(font, WEIGHT[path])
        fit(font, path, original(FONTS[face], face))
        save(font, OUT / f"{script}-{face}.woff2", opt, whole, missing)
        licence = OUT / f"licenses/{path.split('/')[0]}-OFL.txt"
        if not licence.exists():
            urllib.request.urlretrieve(f"{BASE}{path.split('/')[0]}/OFL.txt", licence)
            print(f"  new: name it in THIRD_PARTY_NOTICES.md. {licence.read_text('utf8').splitlines()[0]}")


def names(languages, single):
    """
    The names of the languages stand in one list, whichever of them is on, each in its own letters and in the shapes of
    its own country. A small font has these, and nobody fetches it before one of them is to be seen. It also has the
    single letters that a language quotes and its small font lacks, such as three of the Dungans' in Japanese. The
    letters of all these fonts were taken from Source Sans, so they go together.

    Letters that join or melt into one another cannot be taken one by one. Those names have a font each, with its rules.
    """
    model = original(FONTS["sans"], "sans")
    # The box for what is not there is drawn: a font without a single line in it is broken to Android's WebView.
    box = TTGlyphPen(None)
    for (x, y), *rest in ([(50, 0), (50, 700), (450, 700), (450, 0)], [(90, 40), (410, 40), (410, 660), (90, 660)]):
        box.moveTo((x, y))
        for point in rest:
            box.lineTo(point)
        box.closePath()
    glyphs, widths, whose = {".notdef": box.glyph()}, {".notdef": (500, 50)}, {}
    alone = []
    for name, script in languages.values():
        if script in ("arabic", "devanagari"):
            font = original(SCRIPTS[script][1])
            missing, opt = keep(font, name, features(script))
            weigh(font, 500)
            fit(font, SCRIPTS[script][1], model)
            save(font, OUT / f"names.{script}.woff2", opt, name, missing)
        elif script:
            alone.append((name, SCRIPTS[script][1], 500))
    # The names stand on the ground by themselves, the letters in the middle of other words.
    for text, path, weight in [*alone, (single, SOURCE, 400)]:
        font = original(path)
        there = font.getGlyphSet(location={"wght": weight})
        for c in text:
            if c in glyphs:
                assert whose[c] == path, f"{c} has one shape in {whose[c]} and another in {path}"
                continue
            whose[c] = path
            glyph = there[font.getBestCmap()[ord(c)]]
            k = 1000 / font["head"].unitsPerEm * LARGER.get(path, 1)
            strokes, pen = DecomposingRecordingPen(there), TTGlyphPen(None)
            glyph.draw(strokes)
            strokes.replay(TransformPen(pen, (k, 0, 0, k, 0, 0)))
            glyphs[c] = pen.glyph()
            glyphs[c].recalcBounds(glyphs)
            widths[c] = (round(glyph.width * k), glyphs[c].xMin)
    new = FontBuilder(1000, isTTF=True)
    new.setupGlyphOrder(list(glyphs))
    new.setupCharacterMap({ord(c): c for c in glyphs if len(c) == 1})
    new.setupGlyf(glyphs)
    new.setupHorizontalMetrics(widths)
    new.setupHorizontalHeader()
    new.setupNameTable({"familyName": "Diufang Names", "styleName": "Regular"})
    new.setupOS2()
    new.setupPost(keepGlyphNames=False)
    new.font["head"].created = new.font["head"].modified = model["head"].modified
    fit(new.font, None, model)
    new.font.flavor = "woff2"
    new.font.save(OUT / "names.woff2")
    print(f"{'names':20} {''.join(c for c in glyphs if len(c) == 1)} {(OUT / 'names.woff2').stat().st_size} bytes")


# What stands in one is not to be seen in the game. Neither an address nor a pattern for the names of files begins one.
COMMENT = re.compile(r"(?:^|(?<=\s))//.*$|(?:^|(?<=[\s({]))/\*[\s\S]*?\*/", re.M)

if __name__ == "__main__":
    plain = set(map(chr, range(0x20, 0x7F))) | set("\u00a0·×—–…“”‘’")
    rows = re.findall(r"\{ id: '([\w-]+)', name: '([^']+)', tag: '([\w-]+)'(.*)\}", (ROOT / "src/languages.ts").read_text("utf8"))
    languages = {id: (name, (re.search(r"script: '(\w+)'", rest) or [0, None])[1]) for id, name, _, rest in rows}
    # Days, months and lists, which a browser writes by itself.
    ask = "import('./scripts/letters.ts').then(({ unwritten }) => console.log(JSON.stringify(process.argv.slice(1).map(unwritten))))"
    locales = [(re.search(r"locale: '([\w-]+)'", rest) or [0, tag])[1] for _, _, tag, rest in rows]
    told = subprocess.run(["node", "--experimental-strip-types", "-e", ask, *locales], cwd=ROOT, stdout=subprocess.PIPE, check=True).stdout
    dates = {id: set(all) for (id, *_), all in zip(rows, json.loads(told))}

    # © stands in the licences.
    chars = plain | set("、。，：；！？（）《》「」→←↑↓°½№©") | dates["zh"]
    for pat in ("src/**/*.ts", "src/**/*.tsx", "rules/*.json", "index.html"):
        for f in ROOT.glob(pat):
            # The names of the languages have a font of their own, and what a phone says it says in its letters.
            if f.name not in ("languages.ts", "phone.ts"):
                chars |= {c for c in COMMENT.sub("", f.read_text("utf8")) if ord(c) > 0x7F}
    OUT.mkdir(parents=True, exist_ok=True)
    cut("display", "".join(sorted(chars)), OUT / "display.woff2", None)
    cut("sans", "".join(sorted(chars)), OUT / "sans.woff2", (400, 700))
    cut("earth", "丢方", OUT / "earth.woff2", None)

    # The names of the game stand in every language as they sound.
    tradition = (ROOT / "src/content/tradition.ts").read_text("utf8")
    sounds = set("".join(re.findall(r"sound: '([^']+)'", tradition)))
    # In Traditional Chinese they stand as they are written there.
    own = str.maketrans(*re.search(r"SIMPLIFIED = '(.+)';\s+const TRADITIONAL = '(.+)'", tradition).groups())
    used = {"traditional": plain | set("".join(re.findall(r"name: '([^']+)'", tradition)).translate(own))}
    for f in sorted((ROOT / "src/texts").glob("*.json")):
        script = languages[f.stem][1]
        texts = (t.get(f.stem, "") for place, all in json.loads(f.read_text("utf8")).items() if place != "src/content/phone.ts" for t in all.values())
        used[script] = used.get(script, plain) | set("".join(texts)) | dates[f.stem]
    quoted, chinese = set(), set(map(chr, original(FONTS["sans"], "sans").getBestCmap())) & chars
    for script, own in used.items():
        there = original(SCRIPTS[script][1]).getBestCmap()
        quoted |= {c for c in own - chinese if c.isalpha() and (ord(c) not in there or script in JOINED and common(c))}
    names(languages, "".join(sorted(quoted)))
    for old in OUT.glob("*-*.woff2"):
        if old.stem.split("-")[0] not in used:
            old.unlink()
    for script, chars in used.items():
        letters(script, "".join(sorted(chars)), sounds)
