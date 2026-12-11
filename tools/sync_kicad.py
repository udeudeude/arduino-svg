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
SIGNALS=ROOT/"sources"/"kicad"/"module-symbol-pin-map.json"

def generated():
    out={}
    pinmap=json.loads(SIGNALS.read_text(encoding="utf-8"))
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
        definition=convert(source.read_text(encoding="utf-8"),
              label,component_id,url,REV,
              board_footprint=component_id in ("uno-r3-connector","nano-connector"))
        if component_id in pinmap["parts"]:
            # Functional pin names come from a separate, pinned KiCad symbol
            # rather than guessed numerical Arduino pin identities.
            names=pinmap["parts"][component_id]["pins"]
            if set(names)!={pin["id"] for pin in definition["pins"]}:
                raise ValueError(f"Symbol-to-footprint pad mismatch: {component_id}")
            for pin in definition["pins"]:
                pin["signal"]=names[pin["id"]]
            repeated={}
            for pad,signal in names.items():
                repeated.setdefault(signal,[]).append(pad)
            definition["nets"]=[sorted(group,key=int)
                 for group in repeated.values() if len(group)>1]
            definition["nets"].sort(key=lambda group:int(group[0]))
            supplies=[pad for pad,signal in names.items() if signal=="+5V"]
            grounds=[pad for pad,signal in names.items() if signal=="GND"]
            if len(supplies)!=1 or not grounds:
                raise ValueError(f"Missing unambiguous supply metadata: {component_id}")
            definition["powerPins"]={"supply":supplies[0],
                                       "ground":sorted(grounds,key=int)[0]}
            definition["artwork"]["pinoutSourceUrl"]=pinmap["sourceUrl"]
            definition["artwork"]["pinoutRevision"]=pinmap["revision"]
        out[component_id]=definition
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
