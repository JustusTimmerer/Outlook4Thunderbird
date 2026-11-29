"""Build the Outlook Classic Style add-on for Thunderbird."""
import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
ADDON = ROOT / "addon"


def release_files(metadata):
    # Only release inputs go into an XPI, including when the working tree has
    # screenshots, editor backups, local fixtures or previous review reports.
    files = {
        "manifest.json", *metadata["background"]["scripts"], *metadata["icons"].values(),
        "font-choice.js", "data/public_suffix_list.dat", "header/header.html", "header/header.css", "header/header.js",
        "options/options.html", "options/options.css", "options/options.js", "skin/fonts/ui.css",
        "skin/fonts/LICENSE.txt", "skin/fonts/NotoSans-LICENSE.txt", "skin/fonts/heros/NOTICE.txt",
        "skin/fonts/heros/GUST-FONT-LICENSE.txt", "skin/fonts/heros/lppl-1-3c.txt",
        "skin/fonts/selawk.woff2", "skin/fonts/selawksb.woff2", "skin/fonts/selawkb.woff2",
        "skin/fonts/noto-sans.ttf", "skin/fonts/heros/texgyreheros-regular.otf",
        "skin/fonts/heros/texgyreheros-bold.otf", "skin/fonts/heros/texgyreheros-italic.otf",
        "skin/fonts/heros/texgyreheros-bolditalic.otf",
        "experiment/mail.js", "experiment/schema.json", "skin/window.css", "skin/mail.css",
        "skin/reader.css", "skin/message.css", "skin/message-noto.css", "skin/message-outlook.css",
    }
    files.update(f"skin/icons/{icon}.svg" for icon in ("folder", "inbox", "drafts", "sent", "trash"))
    files.update(path.relative_to(ADDON).as_posix() for path in (ADDON / "_locales").glob("*/messages.json"))
    return files


def write_archive(output, files):
    output.parent.mkdir(exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, delete=False) as staged:
        temporary = Path(staged.name)
    try:
        with ZipFile(temporary, "w") as archive:
            for filename, source in sorted(files.items()):
                entry = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED)
        temporary.chmod(0o644)
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    print(output)


def build(include_source=False):
    metadata = json.loads((ADDON / "manifest.json").read_text(encoding="utf-8"))
    basename = f"outlook-classic-style-{metadata['version']}"
    files = {name: ADDON / name for name in release_files(metadata)}
    files["LICENSE"] = ROOT / "LICENSE"
    write_archive(ROOT / "dist" / f"{basename}.xpi", files)
    if include_source:
        sources = {path.relative_to(ROOT).as_posix(): path for path in files.values()}
        for name in ("build.py", "README.md", "tests/review.test.cjs", "tests/sender-scenarios.json",
                     "review/thunderbird-vanilla-175.png", "review/outlook-classic-same-inbox-175.png",
                     "review/sender-warning.png"):
            sources[name] = ROOT / name
        write_archive(ROOT / "dist" / f"{basename}-source.zip", sources)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edition", choices=["full"], help=argparse.SUPPRESS)
    parser.add_argument("--source", action="store_true", help="also package the source, documentation and tests")
    args = parser.parse_args()
    build(include_source=args.source)
