#!/usr/bin/env python3
"""
Builds a clean, lightweight, ready-to-share installer archive:
  release/AirEnglish-Installer.zip

- Includes pre-built frontend/dist (friend does NOT need Node.js or npm!)
- Excludes personal data/ (your SQLite DB, journals, and API keys stay private)
- Preserves +x permissions for Linux/macOS scripts and CRLF endings for Windows .bat
"""

import os
import stat
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RELEASE_DIR = ROOT / "release"
ZIP_PATH = RELEASE_DIR / "AirEnglish-Installer.zip"

INCLUDE_PATHS = [
    "backend",
    "assets",
    "frontend/dist",
    "run.py",
    "launch.sh",
    "install.sh",
    "Install-Windows.bat",
    "README.md",
]

EXECUTABLE_FILES = {"run.py", "launch.sh", "install.sh", "backend/server.py"}


def add_file_to_zip(zf: zipfile.ZipFile, src: Path, rel_arc: str) -> None:
    arc_path = f"AirEnglish/{rel_arc}"
    info = zipfile.ZipInfo(arc_path)
    info.compress_type = zipfile.ZIP_DEFLATED

    is_exec = rel_arc in EXECUTABLE_FILES or rel_arc.endswith(".sh")
    unix_mode = 0o755 if is_exec else 0o644
    info.external_attr = (stat.S_IFREG | unix_mode) << 16

    data = src.read_bytes()
    if rel_arc.endswith(".bat"):
        # Normalize to CRLF for Windows cmd.exe
        text = data.decode("utf-8").replace("\r\n", "\n").replace("\n", "\r\n")
        data = text.encode("utf-8")
    elif rel_arc.endswith(".sh") or rel_arc.endswith(".py"):
        # Normalize to LF for Unix shebangs
        text = data.decode("utf-8").replace("\r\n", "\n")
        data = text.encode("utf-8")

    zf.writestr(info, data)


def build_package() -> Path:
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        raise FileNotFoundError(
            "frontend/dist/index.html یافت نشد! ابتدا در پوشه frontend دستور npm run build را اجرا کنید."
        )

    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for item in INCLUDE_PATHS:
            p = ROOT / item
            if not p.exists():
                continue
            if p.is_file():
                add_file_to_zip(zf, p, item)
            else:
                for sub in sorted(p.rglob("*")):
                    if sub.is_dir():
                        continue
                    if "__pycache__" in sub.parts or sub.suffix in (".pyc", ".pyo"):
                        continue
                    rel = sub.relative_to(ROOT).as_posix()
                    add_file_to_zip(zf, sub, rel)

    size_kb = round(ZIP_PATH.stat().st_size / 1024, 1)
    print(f"✅ بسته نصبی آماده ارسال ساخته شد: {ZIP_PATH} ({size_kb} KB)")
    return ZIP_PATH


if __name__ == "__main__":
    build_package()
