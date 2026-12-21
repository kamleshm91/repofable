"""Shared colors. Hex is sRGB; vertex colors in the GLB are linear, so convert once here."""


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hex_color):
    h = hex_color.lstrip("#")
    return tuple(_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def grey(v):
    return (v, v, v)


# Slots: what three.js may recolor per building. Slot values are stored in the _SLOT vertex attribute.
SLOT_FIXED, SLOT_WALL, SLOT_ROOF, SLOT_ACCENT = 0, 1, 2, 3

STONE = rgb("#BDB5A6")
STONE_DARK = rgb("#9C9486")
WOOD = rgb("#B9835A")
WOOD_DARK = rgb("#8F5E3C")
WOOD_DEEP = rgb("#6B4429")
GLASS = rgb("#A9D8EA")
GOLD = rgb("#E7B04A")
LEAF = rgb("#4FA83D")
LEAF_LIGHT = rgb("#6CC04A")
SOIL = rgb("#6B4A32")
FLOWERS = [rgb("#F2708C"), rgb("#FFD23F"), rgb("#FFFFFF"), rgb("#FF8A3D")]
SOOT = rgb("#3A302B")
