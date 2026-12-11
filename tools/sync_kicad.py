#!/usr/bin/env python3
"""Regenerate pinned KiCad footprint registry entries from vendored source files."""
import argparse
import json
import pathlib
import sys

from import_kicad import convert

ROOT=pathlib.Path(__file__).resolve().parents[1]
REV="7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd"
REGISTRY=ROOT/"registry"/"components.json"

def generated():
    out={}
    footprints = [
        ("dip8", "DIP-8 footprint", "Package_DIP", "DIP-8_W7.62mm"),
        ("dip14", "DIP-14 footprint", "Package_DIP", "DIP-14_W7.62mm"),
        ("dip16", "DIP-16 footprint", "Package_DIP", "DIP-16_W7.62mm"),
        ("soic8", "SOIC-8 footprint", "Package_SO", "SOIC-8_3.9x4.9mm_P1.27mm"),
        ("soic14", "SOIC-14 footprint", "Package_SO", "SOIC-14_3.9x8.7mm_P1.27mm"),
        ("soic16", "SOIC-16 footprint", "Package_SO", "SOIC-16_3.9x9.9mm_P1.27mm"),
        ("to220", "TO-220-3 footprint", "Package_TO_SOT_THT", "TO-220-3_Vertical"),
        ("r0805", "0805 resistor land pattern", "Resistor_SMD", "R_0805_2012Metric"),
        ("c0805", "0805 capacitor land pattern", "Capacitor_SMD", "C_0805_2012Metric"),
        ("uno-r3-connector", "Arduino Uno R3 mating footprint", "Module", "Arduino_UNO_R3"),
        ("nano-connector", "Arduino Nano mating footprint", "Module", "Arduino_Nano"),
    ]
    for component_id, label, library, stem in footprints:
        source=ROOT/"sources"/"kicad"/(stem+".kicad_mod")
        url=f"https://github.com/KiCad/kicad-footprints/blob/{REV}/{library}.pretty/{stem}.kicad_mod"
        out[component_id]=convert(source.read_text(encoding="utf-8"),
              label,component_id,url,REV,
              board_footprint=component_id in ("uno-r3-connector","nano-connector"))
    return out

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    exclusive=parser.add_mutually_exclusive_group(required=True)
    exclusive.add_argument("--emit",action="store_true",help="Print machine-readable entries")
    exclusive.add_argument("--check",action="store_true",help="Fail if checked-in registry is stale")
    exclusive.add_argument("--write",action="store_true",help="Regenerate checked-in registry")
    args=parser.parse_args()
    entries=generated()
    if args.emit:
        print("ATLAS_ENTRIES="+json.dumps(entries,ensure_ascii=True,separators=(",",":")))
        return 0
    registry=json.loads(REGISTRY.read_text(encoding="utf-8"))
    if args.check:
        mismatched=[key for key,value in entries.items() if registry["components"].get(key)!=value]
        if mismatched:
            print("Generated entries out of date:",", ".join(mismatched),file=sys.stderr)
            return 1
        print(f"Checked {len(entries)} KiCad footprint entries against pinned source.")
        return 0
    registry["components"].update(entries)
    REGISTRY.write_text(json.dumps(registry,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(f"Regenerated {len(entries)} KiCad footprint entries.")
    return 0

if __name__=="__main__":
    sys.exit(main())
