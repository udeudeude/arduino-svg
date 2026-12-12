"""Load optional, immutable KiCad footprint sources for the agent harness.

The web editor fetches this same source-backed pack on demand. This loader
generates it locally so Python has identical connector identities and provenance.
"""
import hashlib
import json
import pathlib
import re

from import_kicad import convert

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "registry" / "optional-kicad.json"
REVISION = "7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd"


def entries():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    if (manifest.get("schemaVersion") != 1 or manifest.get("revision") != REVISION
            or manifest.get("license") != "CC-BY-SA-4.0"):
        raise ValueError("Unsupported optional footprint manifest")
    output = {}
    for item in manifest["parts"]:
        stem, component_id = item["stem"], item["id"]
        if not re.fullmatch(r"[-_A-Za-z0-9.]+", stem) or not re.fullmatch(r"[a-z0-9-]+", component_id):
            raise ValueError("Invalid optional footprint path or identifier")
        if item["localPath"] != f"sources/kicad/extra/{stem}.kicad_mod":
            raise ValueError("Unexpected optional footprint source path")
        source_path = ROOT / item["localPath"]
        raw = source_path.read_bytes()
        actual = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
        if actual != item["sha"]:
            raise ValueError(f"Pinned source digest mismatch: {stem}")
        if component_id in output:
            raise ValueError(f"Duplicate optional footprint: {component_id}")
        definition = convert(raw.decode("utf-8"), item["name"], component_id,
                             item["sourceUrl"], manifest["revision"])
        definition["category"] = item["category"]
        definition["subtitle"] = (
            "Physical KiCad land pattern · 14 SVG units/mm; not an assembled component"
        )
        definition["artwork"] = {
            "source": manifest["source"],
            "sourceUrl": item["sourceUrl"],
            "revision": manifest["revision"],
            "author": manifest["attribution"],
            "license": manifest["license"],
            "accuracy": "Pad centers and footprint outlines scaled from pinned KiCad source at 14 SVG units/mm; not a populated component.",
            "representation": "pcb-footprint",
            "sourceBlobSha": item["sha"],
        }
        # Generated JavaScript artwork does not print potentially illegible fine-pitch
        # package numbering. Electrical identification stays in the inspector/harness.
        definition["art"] = [shape for shape in definition["art"]
                             if shape["tag"] != "text"]
        output[component_id] = definition
    return output


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Validate licensed source pack and print summary")
    parser.add_argument("--geometry", action="store_true", help="Emit connector geometry for cross-language checks")
    args = parser.parse_args()
    result = entries()
    if args.geometry:
        print(json.dumps({key: {"size": value["size"], "pins": value["pins"], "artwork": value["artwork"]}
                          for key, value in result.items()}, ensure_ascii=False))
        raise SystemExit(0)
    print(f"Verified {len(result)} optional KiCad footprints, "
          f"{sum(len(part['pins']) for part in result.values())} pin locations.")
