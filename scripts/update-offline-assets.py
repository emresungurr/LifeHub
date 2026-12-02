#!/usr/bin/env python3
"""Refresh the checked-in service worker's first-party release assets."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("version", help="Release version in the form m7.1")
args = parser.parse_args()
if not re.fullmatch(r"m\d+\.\d+", args.version):
    parser.error("Use a release version such as m7.1.")

public = Path(__file__).resolve().parents[1] / "public"
worker = public / "sw.js"
assets = {
    path.relative_to(public).as_posix(): "sha256-" + base64.b64encode(hashlib.sha256(path.read_bytes()).digest()).decode("ascii")
    for path in sorted(public.rglob("*"))
    if path.is_file() and path != worker and not any(part.startswith(".") for part in path.relative_to(public).parts)
}
manifest = json.dumps(assets, indent=2)
fingerprint = hashlib.sha256(manifest.encode()).hexdigest()[:12]
block = (
    "// BEGIN GENERATED RELEASE\n"
    f"const version = \"{args.version}\";\n"
    f"const fingerprint = \"{fingerprint}\";\n"
    f"const integrity = {manifest};\n"
    "// END GENERATED RELEASE"
)
source, count = re.subn(r"// BEGIN GENERATED RELEASE\n.*?// END GENERATED RELEASE", lambda _match: block,
                        worker.read_text(encoding="utf-8"), flags=re.DOTALL)
if count != 1:
    parser.error("Expected exactly one generated release block in public/sw.js.")
worker.write_text(source, encoding="utf-8")
