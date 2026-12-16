"""Validate and package RowTuner for YouTube for Chrome Web Store and Firefox Add-ons."""

import json
import shutil
import sys
import zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
EXT_DIR = ROOT / "extension"
DIST_DIR = ROOT / "dist"
CHROME_DIR = DIST_DIR / "chrome"
FIREFOX_DIR = DIST_DIR / "firefox"

EXCLUDED_NAMES = {".DS_Store", "Thumbs.db"}

FIREFOX_GECKO_SETTINGS = {
    "gecko": {
        "id": "rowtuner-for-youtube@rowtuner.dev",
        "strict_min_version": "109.0",
        "data_collection_permissions": {
            "required": ["none"],
        },
    }
}


def validate_extension() -> dict:
    manifest_path = EXT_DIR / "manifest.json"
    if not manifest_path.is_file():
        raise RuntimeError(f"Missing manifest: {manifest_path}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    if manifest.get("manifest_version") != 3:
        raise RuntimeError("manifest_version must be 3")

    if manifest.get("name") != "RowTuner for YouTube":
        raise RuntimeError(f"Unexpected extension name: {manifest.get('name')!r}")

    if "browser_specific_settings" in manifest:
        raise RuntimeError("Base Chrome manifest must not include browser_specific_settings")

    # Validate icons exist and match declared dimensions
    for size_str, rel_path in manifest.get("icons", {}).items():
        expected = int(size_str)
        icon_file = EXT_DIR / rel_path
        if not icon_file.is_file():
            raise RuntimeError(f"Missing icon file: {icon_file}")
        with Image.open(icon_file) as im:
            if im.size != (expected, expected):
                raise RuntimeError(
                    f"Icon {rel_path} is {im.size}, expected ({expected}, {expected})"
                )

    # Validate all 8 locales
    expected_locales = ("en", "pl", "es", "de", "fr", "pt_BR", "ja", "ko")
    for locale in expected_locales:
        msg_path = EXT_DIR / "_locales" / locale / "messages.json"
        if not msg_path.is_file():
            raise RuntimeError(f"Missing locale file: {msg_path}")
        messages = json.loads(msg_path.read_text(encoding="utf-8"))
        name = messages.get("extName", {}).get("message", "")
        desc = messages.get("extDescription", {}).get("message", "")
        if not name:
            raise RuntimeError(f"Locale '{locale}' missing extName")
        if not desc or len(desc) > 132:
            raise RuntimeError(
                f"Locale '{locale}' extDescription length is {len(desc)} (must be 1..132)"
            )

    # Validate all declared content scripts and popup exist
    popup = manifest.get("action", {}).get("default_popup")
    if not popup or not (EXT_DIR / popup).is_file():
        raise RuntimeError(f"Missing default_popup: {popup}")

    for cs in manifest.get("content_scripts", []):
        for key in ("js", "css"):
            for rel in cs.get(key, []):
                if not (EXT_DIR / rel).is_file():
                    raise RuntimeError(f"Missing content_script {key} file: {rel}")

    return manifest


def copy_clean_tree(src: Path, dst: Path):
    if dst.exists():
        shutil.rmtree(dst)

    def ignore(_dirpath, names):
        return [n for n in names if n in EXCLUDED_NAMES or n.startswith(".")]

    shutil.copytree(src, dst, ignore=ignore)


def write_posix_zip(source_dir: Path, zip_path: Path):
    if zip_path.exists():
        zip_path.unlink()

    files = sorted(p for p in source_dir.rglob("*") if p.is_file())
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file_path in files:
            arcname = file_path.relative_to(source_dir).as_posix()
            zf.write(file_path, arcname=arcname)

    size_kb = zip_path.stat().st_size / 1024
    print(f"Packaged {zip_path.relative_to(ROOT)} ({size_kb:.1f} KB, {len(files)} files)")


def main():
    manifest = validate_extension()
    version = manifest["version"]
    DIST_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Chrome / Chromium package
    copy_clean_tree(EXT_DIR, CHROME_DIR)
    chrome_zip = DIST_DIR / f"rowtuner-for-youtube-v{version}-chrome.zip"
    write_posix_zip(CHROME_DIR, chrome_zip)

    # 2. Firefox Add-ons package (injects browser_specific_settings.gecko)
    copy_clean_tree(EXT_DIR, FIREFOX_DIR)
    ff_manifest_path = FIREFOX_DIR / "manifest.json"
    ff_manifest = json.loads(ff_manifest_path.read_text(encoding="utf-8"))
    ff_manifest["browser_specific_settings"] = FIREFOX_GECKO_SETTINGS
    ff_manifest_path.write_text(
        json.dumps(ff_manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    firefox_zip = DIST_DIR / f"rowtuner-for-youtube-v{version}-firefox.zip"
    write_posix_zip(FIREFOX_DIR, firefox_zip)

    print("Validation and packaging succeeded.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Build failed: {exc}", file=sys.stderr)
        sys.exit(1)
