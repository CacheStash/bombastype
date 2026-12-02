"""
GID (Glyph Index) Scrambler for Web Preview / Tester Fonts
==========================================================
Mengacak urutan fisik Glyph ID (GID 1..N-1) di dalam file .ttf / .otf menggunakan
fontTools.ttLib.reorderGlyphs agar di FontLab/Glyphs (bahkan dalam mode Sort: Index)
urutan huruf menjadi acak (misal: 7, a, H, 9, &, ...) dan tidak bisa di-Shift-select A-Z.

- GID 0 (.notdef) selalu dipertahankan di posisi 0 sesuai spesifikasi OpenType.
- 100% mempertahankan Variable Font (fvar/gvar/HVAR), Kerning (GPOS/kern),
  dan OpenType Features (GSUB: ligatures, alternates, ss01-ss20, swsh, calt).
- TIDAK pernah menimpa file master asli: output selalu disimpan ke subfolder `tester_scrambled/`.

Cara pakai:
  python scripts/scramble_gid.py <file_atau_folder> [file_atau_folder_lain...]
  atau drag-and-drop file/folder font langsung ke `scripts/scramble_gid.bat`.
"""

import os
import sys
import random
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.ttLib.reorderGlyphs import reorderGlyphs

SUPPORTED_EXTS = {".ttf", ".otf"}


def scramble_font_gid(input_path: Path, output_path: Path, seed: int | None = None) -> dict:
    font = TTFont(str(input_path))
    orig_order = list(font.getGlyphOrder())

    if len(orig_order) <= 2:
        font.save(str(output_path))
        return {"glyphs": len(orig_order), "changed": False}

    # GID 0 (.notdef) wajib tetap di indeks 0 sesuai spesifikasi OpenType
    first_glyph = orig_order[0]
    rest = orig_order[1:]

    rng = random.Random(seed) if seed is not None else random.SystemRandom()
    rng.shuffle(rest)
    new_order = [first_glyph] + rest

    # Reorder seluruh tabel internal secara konsisten (glyf/CFF/hmtx/cmap/GSUB/GPOS/gvar/HVAR/kern)
    reorderGlyphs(font, new_order)

    # Sinkronkan urutan tabel post jika format 2.0 (nanti Worker juga strip ke Format 3.0)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(output_path))

    info = {
        "glyphs": len(new_order),
        "has_fvar": "fvar" in font,
        "has_gvar": "gvar" in font,
        "has_gsub": "GSUB" in font,
        "has_gpos": "GPOS" in font,
        "has_kern": "kern" in font,
        "sample_first_10": new_order[1:11],
    }
    font.close()
    return info


def collect_font_files(targets: list[str]) -> list[Path]:
    files: list[Path] = []
    for raw in targets:
        p = Path(raw).resolve()
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS:
            files.append(p)
        elif p.is_dir():
            for child in sorted(p.iterdir()):
                if child.is_file() and child.suffix.lower() in SUPPORTED_EXTS:
                    files.append(child)
    return files


def main():
    if len(sys.argv) < 2:
        print("Usage: python scramble_gid.py <font.ttf|font.otf|folder> [...]")
        sys.exit(1)

    font_files = collect_font_files(sys.argv[1:])
    if not font_files:
        print("No .ttf or .otf files found.")
        sys.exit(1)

    print(f"Found {len(font_files)} font(s) to scramble GID order...\n")
    ok = 0
    for src in font_files:
        out_dir = src.parent / "tester_scrambled"
        dst = out_dir / src.name
        try:
            info = scramble_font_gid(src, dst)
            ok += 1
            tags = [k.replace("has_", "").upper() for k in ("has_fvar", "has_gvar", "has_gsub", "has_gpos", "has_kern") if info.get(k)]
            print(f"[OK] {src.name} -> tester_scrambled/{src.name}")
            print(f"     Glyphs: {info['glyphs']} | Preserved: {', '.join(tags) or 'Basic'}")
            print(f"     First 10 GIDs: {', '.join(info['sample_first_10'])}")
        except Exception as exc:
            print(f"[ERR] {src.name}: {exc}")

    print(f"\nDone: {ok}/{len(font_files)} font(s) processed into `tester_scrambled/`.")


if __name__ == "__main__":
    main()
