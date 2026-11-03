"""Regenerate font readiness glyphs after changing bundled fonts (requires fonttools[woff])."""
import json
import unicodedata
from pathlib import Path
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
manifest = json.loads((root / "packages/core/font-manifest.ts").read_text().removeprefix("export default ").strip().removesuffix(";"))
probes = {}
for font in manifest:
    chars = []
    for face in font["faces"]:
        cmap = TTFont(root / ("public" + face["path"])).getBestCmap()
        ranges = [tuple(int(value, 16) for value in item.strip()[2:].split("-")) for item in face["unicodeRange"].split(",")]
        covered = [code for code in cmap if any(item[0] <= code <= item[-1] for item in ranges)]
        eligible = [code for code in covered if unicodedata.category(chr(code)).startswith("L")]
        if not eligible:
            eligible = [code for code in covered if unicodedata.category(chr(code)).startswith("S")]
        if not eligible:
            raise ValueError(f"No usable readiness glyph: {face['path']}")
        code = next((ord(char) for char in "AЇҐĀӐӔѢѣ₴" if ord(char) in eligible), min(eligible))
        chars.append(chr(code))
    probes[font["id"]] = " ".join(chars)
(root / "packages/core/font-probes.ts").write_text(
    "// Derived from actual cmap tables and declared unicode ranges of bundled WOFF2 files.\n"
    "// One supported letter per face, or its currency glyph when the face has no letters.\n"
    "export const FONT_PROBES: Record<string, string> = " + json.dumps(probes, ensure_ascii=False, indent=2) + ";\n"
)
