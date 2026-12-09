from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from pathlib import Path

base = Path("ios/ChessCoach/Resources/Fonts")

def make(src, family, ps_prefix, weights, axis="wght"):
    for weight, style in weights:
        font = TTFont(base / src)
        inst = instantiateVariableFont(font, {axis: weight}, inplace=True, updateFontNames=False)
        name = inst["name"]
        for rec in list(name.names):
            if rec.nameID in (1, 2, 3, 4, 6, 16, 17):
                name.removeNames(nameID=rec.nameID)
        name.setName(family, 1, 3, 1, 0x409)
        name.setName(style, 2, 3, 1, 0x409)
        name.setName(f"{ps_prefix}-{style}", 3, 3, 1, 0x409)
        name.setName(f"{family} {style}", 4, 3, 1, 0x409)
        name.setName(f"{ps_prefix}-{style}", 6, 3, 1, 0x409)
        name.setName(family, 16, 3, 1, 0x409)
        name.setName(style, 17, 3, 1, 0x409)
        inst["OS/2"].usWeightClass = weight
        inst["head"].macStyle = 1 if weight >= 700 else 0
        out = base / f"{ps_prefix}-{style}.ttf"
        inst.save(out)
        print(out, out.stat().st_size)

make("Manrope.ttf", "Manrope", "Manrope", [(400, "Regular"), (500, "Medium"), (600, "SemiBold"), (700, "Bold"), (800, "ExtraBold")])
make("JetBrainsMono.ttf", "JetBrains Mono", "JetBrainsMono", [(400, "Regular"), (500, "Medium"), (600, "SemiBold"), (700, "Bold")])
