#!/usr/bin/env python3
"""Create an Xcode project from the YouTube-only WebExtension, using Apple's packager."""
import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

NAME = "TimeBack Shorts"
ROOT = Path(__file__).resolve().parents[1]
YOUTUBE = {f"https://{host}/*" for host in ("youtube.com", "www.youtube.com", "m.youtube.com")}
ALLOWED_KEYS = {
    "manifest_version", "name", "version", "description", "icons", "content_scripts",
    "minimum_chrome_version", "content_security_policy",
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("platform", choices=("ios", "macos"))
parser.add_argument("organization", help="Your reverse-DNS prefix, e.g. com.example")
parser.add_argument("output", type=Path, help="A new directory for the generated project")
args = parser.parse_args()
if not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z][A-Za-z0-9-]*)+", args.organization):
    parser.error("Use a reverse-DNS organization prefix.")
output = args.output.resolve()
if output.exists():
    parser.error("Choose a new output directory to preserve existing projects.")
src = ROOT / "shorts-only"
manifest = json.loads((src / "manifest.json").read_text())
if manifest.get("manifest_version") != 3 or set(manifest) - ALLOWED_KEYS:
    parser.error("The standalone manifest has unreviewed capabilities.")
entries = manifest.get("content_scripts", [])
if not entries or set().union(*(set(entry["matches"]) for entry in entries)) != YOUTUBE:
    parser.error("Only the three explicit YouTube HTTPS hosts are supported.")
files = set()
for entry in entries:
    if set(entry) - {"matches", "js", "css", "run_at", "all_frames"} or entry.get("all_frames", False):
        parser.error("Only top-level declarative content scripts are supported.")
    files.update(entry.get("js", []))
    files.update(entry.get("css", []))
icons = set(manifest.get("icons", {}).values())
if not all(re.fullmatch(r"[A-Za-z0-9_-]+\.(?:js|css)", f) for f in files):
    parser.error("Script and style paths must be local files.")
if not all(re.fullmatch(r"icons/[A-Za-z0-9_-]+\.png", f) for f in icons):
    parser.error("Only local PNG icons are supported.")
with tempfile.TemporaryDirectory(prefix="timeback-shorts-") as temporary:
    staged = Path(temporary)
    for filename in sorted(files | icons | {"manifest.json"}):
        resource = src / filename
        if resource.resolve() != resource or not resource.is_file():
            parser.error(f"Missing or linked extension resource: {filename}")
        target = staged / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(resource, target)
    subprocess.run([
        "xcrun", "safari-web-extension-packager", str(staged), "--app-name", NAME,
        "--bundle-identifier", args.organization + ".TimeBack-Shorts", "--" + args.platform + "-only",
        "--swift", "--no-open", "--copy-resources", "--no-prompt", "--project-location", str(output),
    ], check=True)
project = output / NAME
handler = project / (NAME + " Extension") / "SafariWebExtensionHandler.swift"
if not handler.is_file():
    raise SystemExit("Unrecognized Apple project layout. Inspect it before building.")
shutil.copyfile(ROOT / "safari" / handler.name, handler)
if args.platform == "ios":
    host = project / NAME
    shutil.copyfile(ROOT / "safari" / "ViewController.swift", host / "ViewController.swift")
    shutil.copyfile(ROOT / "safari" / "Main.html", host / "Resources/Base.lproj/Main.html")
    shutil.copyfile(ROOT / "safari" / "Style.css", host / "Resources/Style.css")
print(project / (NAME + ".xcodeproj"))
