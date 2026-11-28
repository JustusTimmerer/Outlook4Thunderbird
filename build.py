"""Build the full local add-on and its public-API submission edition."""
import argparse
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
ADDON = ROOT / "addon"
SUBMISSION = ROOT / "submission"


def manifest(directory):
    return json.loads((directory / "manifest.json").read_text(encoding="utf-8"))


def release_files(metadata, public):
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
    }
    if public:
        files.add("options/layout.js")
    else:
        files.update(("experiment/mail.js", "experiment/schema.json", "skin/window.css", "skin/mail.css",
                      "skin/reader.css", "skin/message.css", "skin/message-noto.css", "skin/message-outlook.css"))
        files.update(f"skin/icons/{icon}.svg" for icon in ("folder", "inbox", "drafts", "sent", "trash"))
    files.update(path.relative_to(ADDON).as_posix() for path in (ADDON / "_locales").glob("*/messages.json"))
    return files


def write_archive(output, contents):
    output.parent.mkdir(exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, delete=False) as staged:
        temporary = Path(staged.name)
    try:
        with ZipFile(temporary, "w") as archive:
            for filename, data in sorted(contents.items()):
                entry = ZipInfo(filename, (2026, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
        temporary.chmod(0o644)
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    print(output)


def build(public, include_source=False):
    metadata = manifest(SUBMISSION if public else ADDON)
    name = "charcoal-mail" if public else "outlook-classic-style"
    basename = f"{name}-{metadata['version']}"
    public_files = {"manifest.json", "background.js", "options/options.html", "options/layout.js"}
    sources = {ROOT / "build.py", ROOT / "SUBMISSION.md"}
    contents = {}
    for filename in release_files(metadata, public):
        if public and filename.startswith("_locales/"):
            messages = {}
            for base in (ADDON, SUBMISSION):
                path = base / filename
                sources.add(path)
                messages.update(json.loads(path.read_text(encoding="utf-8")))
            contents[filename] = (json.dumps(messages, ensure_ascii=False, indent=2) + "\n").encode()
        else:
            base = SUBMISSION if public and filename in public_files else ADDON
            path = base / filename
            sources.add(path)
            contents[filename] = path.read_bytes()
    write_archive(ROOT / "dist" / f"{basename}.xpi", contents)
    if include_source:
        write_archive(ROOT / "dist" / f"{basename}-source.zip",
                      {p.relative_to(ROOT).as_posix(): p.read_bytes() for p in sources})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edition", choices=["full", "submission", "both"], default="both")
    parser.add_argument("--source", action="store_true", help="also package the submission edition's build inputs")
    args = parser.parse_args()
    if args.edition != "submission":
        build(public=False)
    if args.edition != "full":
        build(public=True, include_source=args.source)
