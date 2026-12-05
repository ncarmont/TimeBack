#!/usr/bin/env python3
"""Verify the signed iPhone app and its exact Shorts-only resources before installing."""
import argparse
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import plistlib
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("app", type=Path)
parser.add_argument("bundle_id")
parser.add_argument("team")
parser.add_argument("device")
args = parser.parse_args()
app = args.app.resolve()
expected = Path(__file__).resolve().parents[1] / "shorts-only"
extensions = list((app / "PlugIns").glob("*.appex"))
if len(extensions) != 1:
    raise SystemExit("Expected exactly one Safari extension.")
extension = extensions[0]
manifest = json.loads((expected / "manifest.json").read_bytes())
resources = {"manifest.json", *manifest["icons"].values()}
for entry in manifest["content_scripts"]:
    resources.update(entry.get("css", []))
    resources.update(entry.get("js", []))
for resource in resources:
    if (extension / resource).read_bytes() != (expected / resource).read_bytes():
        raise SystemExit("Signed resources differ from the checkout: " + resource)
for item in extension.rglob("*"):
    if item.suffix.lower() in {".js", ".mjs", ".css", ".json", ".html", ".wasm"} and str(item.relative_to(extension)) not in resources:
        raise SystemExit("Unexpected web resource: " + item.name)
if plistlib.loads((extension / "Info.plist").read_bytes())["NSExtension"]["NSExtensionPointIdentifier"] != "com.apple.Safari.web-extension":
    raise SystemExit("Wrong extension point.")
expiries = []
for bundle, identifier in ((app, args.bundle_id), (extension, args.bundle_id + ".Extension")):
    subprocess.run(["codesign", "--verify", "--strict", str(bundle)], check=True)
    info = plistlib.loads((bundle / "Info.plist").read_bytes())
    if info["CFBundleIdentifier"] != identifier:
        raise SystemExit("Wrong app identifier.")
    entitlements = plistlib.loads(subprocess.check_output(["codesign", "-d", "--entitlements", ":-", str(bundle)], stderr=subprocess.DEVNULL))
    if (entitlements.get("application-identifier") != args.team + "." + identifier or
        entitlements.get("com.apple.developer.team-identifier") != args.team):
        raise SystemExit("The actual signature does not match the requested team and app.")
    profile = plistlib.loads(subprocess.check_output(["security", "cms", "-D", "-i", str(bundle / "embedded.mobileprovision")]))
    if profile["TeamIdentifier"] != [args.team] or args.device.lower() not in {d.lower() for d in profile.get("ProvisionedDevices", [])}:
        raise SystemExit("This paid team profile does not include the selected iPhone.")
    with tempfile.TemporaryDirectory() as temp:
        prefix = str(Path(temp) / "signer")
        subprocess.run(["codesign", "-d", "--extract-certificates=" + prefix, str(bundle)], check=True, stderr=subprocess.DEVNULL)
        cert = Path(prefix + "0").read_bytes()
        if cert not in profile["DeveloperCertificates"]:
            raise SystemExit("Signer is not in the embedded Apple profile.")
        end = subprocess.check_output(["openssl", "x509", "-inform", "DER", "-enddate", "-noout"], input=cert).decode().strip()
        expiries.append(parsedate_to_datetime(end.split("=", 1)[1]))
    expiries.append(profile["ExpirationDate"].replace(tzinfo=timezone.utc))
expiry = min(expiries)
if expiry < datetime.now(timezone.utc) + timedelta(days=30):
    raise SystemExit("The signature has fewer than 30 days left. Renew in Xcode first.")
print(f"Verified both signatures, this iPhone and {len(resources)} web resources. Earliest signing expiry: {expiry.isoformat()}")
