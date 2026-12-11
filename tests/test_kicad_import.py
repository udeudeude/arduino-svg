"""Pinned KiCad footprint importer regression and provenance tests."""
import json
import math
import pathlib
import sys
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import import_kicad as converter
import circuit_atlas as atlas

REVISION="7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd"

class FootprintImporterTests(unittest.TestCase):
    def test_pinned_dip_packages(self):
        for count in (8,14,16):
            name=f"DIP-{count}_W7.62mm"
            source=(ROOT/"sources"/"kicad"/(name+".kicad_mod")).read_text()
            ident=f"dip{count}"
            definition=converter.convert(source,f"DIP-{count} (7.62 mm)",ident,
               f"https://github.com/KiCad/kicad-footprints/blob/{REVISION}/Package_DIP.pretty/{name}.kicad_mod",
               REVISION)
            with self.subTest(package=name):
                self.assertEqual(len(definition["pins"]),count)
                self.assertEqual({p["id"] for p in definition["pins"]},
                                 {str(i) for i in range(1,count+1)})
                self.assertEqual(definition["artwork"]["license"],"CC-BY-SA-4.0")
                self.assertEqual(definition["artwork"]["revision"],REVISION)
                self.assertEqual(definition["pinDisplay"],"none")
                self.assertTrue(any(s["tag"]=="path" for s in definition["art"]))
                for pin in definition["pins"]:
                    self.assertTrue(0<=pin["x"]<=definition["size"]["w"])
                    self.assertTrue(0<=pin["y"]<=definition["size"]["h"])
                pin={p["id"]:p for p in definition["pins"]}
                self.assertAlmostEqual(abs(pin["1"]["x"]-pin[str(count)]["x"]),7.62*14,places=2)
                self.assertAlmostEqual(abs(pin["1"]["y"]-pin["2"]["y"]),2.54*14,places=2)
                if ident in atlas.PARTS:
                    self.assertEqual(atlas.PARTS[ident]["pins"],definition["pins"])
                    self.assertEqual(atlas.PARTS[ident]["artwork"],definition["artwork"])
                    self.assertEqual(atlas.PARTS[ident]["size"],definition["size"])
    def test_six_additional_pinned_package_families(self):
        fixtures = [
            ("soic8", "SOIC-8 footprint", "Package_SO", "SOIC-8_3.9x4.9mm_P1.27mm", 8),
            ("soic14", "SOIC-14 footprint", "Package_SO", "SOIC-14_3.9x8.7mm_P1.27mm", 14),
            ("soic16", "SOIC-16 footprint", "Package_SO", "SOIC-16_3.9x9.9mm_P1.27mm", 16),
            ("to220", "TO-220-3 footprint", "Package_TO_SOT_THT", "TO-220-3_Vertical", 3),
            ("r0805", "0805 resistor land pattern", "Resistor_SMD", "R_0805_2012Metric", 2),
            ("c0805", "0805 capacitor land pattern", "Capacitor_SMD", "C_0805_2012Metric", 2),
        ]
        for ident, label, library, stem, count in fixtures:
            with self.subTest(footprint=ident):
                source=(ROOT/"sources"/"kicad"/(stem+".kicad_mod")).read_text()
                url=f"https://github.com/KiCad/kicad-footprints/blob/{REVISION}/{library}.pretty/{stem}.kicad_mod"
                definition=converter.convert(source,label,ident,url,REVISION)
                self.assertEqual(definition,atlas.PARTS[ident],
                    "Checked-in vector art and pin coordinates must match upstream source exactly")
                self.assertEqual(len(definition["pins"]),count)
                self.assertEqual(definition["artwork"]["license"],"CC-BY-SA-4.0")
                self.assertEqual({p["id"] for p in definition["pins"]},
                    {str(i) for i in range(1,count+1)})
                self.assertEqual(definition["pinDisplay"],"none")
                self.assertTrue(all(0<=p["x"]<=definition["size"]["w"] and
                                    0<=p["y"]<=definition["size"]["h"]
                                    for p in definition["pins"]))
                pin={p["id"]:p for p in definition["pins"]}
                if ident.startswith("soic"):
                    self.assertAlmostEqual(pin["2"]["y"]-pin["1"]["y"],1.27*14,places=2)
                    self.assertAlmostEqual(abs(pin["1"]["x"]-pin[str(count)]["x"]),4.95*14,places=2)
                    labels={a["text"]:a["attrs"] for a in definition["art"] if a["tag"]=="text"}
                    self.assertEqual(len(labels),count)
                    for number,position in pin.items():
                        self.assertEqual(labels[number]["x"],position["x"],
                            "Fine-pitch pin numbers must sit on their respective pad")
                        self.assertEqual(labels[number]["text-anchor"],"middle")
                else:
                    self.assertEqual(sum(s["tag"]=="text" for s in definition["art"]),0,
                                     "Tiny or single-row pads must not have obscuring labels")
                if ident=="to220":
                    self.assertAlmostEqual(pin["2"]["x"]-pin["1"]["x"],2.54*14,places=2)
                if ident in ("r0805","c0805"):
                    self.assertAlmostEqual(pin["1"]["y"],pin["2"]["y"],places=3)
                    corners=[s["attrs"]["rx"] for s in definition["art"]
                             if s["tag"]=="rect" and s["attrs"].get("fill")=="#e5b66d"]
                    self.assertEqual(len(corners),2)
                    self.assertTrue(all(abs(corner-3.5)<0.001 for corner in corners),
                        '0805 copper corners must match the source 0.25/0.243902 radius ratios')

    def test_mechanically_scaled_arduino_board_footprints(self):
        fixtures = [
            ("uno-r3-connector", "Arduino Uno R3 mating footprint", "Arduino_UNO_R3", 32),
            ("nano-connector", "Arduino Nano mating footprint", "Arduino_Nano", 30),
        ]
        for ident, name, stem, pin_count in fixtures:
            with self.subTest(part=ident):
                source=(ROOT/"sources"/"kicad"/(stem+".kicad_mod")).read_text()
                url=f"https://github.com/KiCad/kicad-footprints/blob/{REVISION}/Module.pretty/{stem}.kicad_mod"
                definition=converter.convert(source,name,ident,url,REVISION,board_footprint=True)
                # Geometry comes only from the footprint; functional signal names
                # are joined later from the separately pinned KiCad symbol.
                board=atlas.PARTS[ident]
                self.assertEqual(definition["art"],board["art"])
                self.assertEqual(definition["size"],board["size"])
                self.assertEqual([(p["id"],p["x"],p["y"]) for p in definition["pins"]],
                                 [(p["id"],p["x"],p["y"]) for p in board["pins"]])
                self.assertEqual(definition["category"],"Board footprints")
                self.assertEqual(definition["artwork"]["representation"],"pcb-footprint")
                self.assertEqual(definition["artwork"]["license"],"CC-BY-SA-4.0")
                self.assertEqual(len(definition["pins"]),pin_count)
                self.assertEqual({p["id"] for p in definition["pins"]},
                                 {str(i) for i in range(1,pin_count+1)})
                self.assertFalse(any(shape["tag"]=="text" for shape in definition["art"]),
                                 "Never scatter abstract pad indices over a board outline")
                pads={pin["id"]:pin for pin in definition["pins"]}
                if ident=="nano-connector":
                    self.assertAlmostEqual(pads["2"]["y"]-pads["1"]["y"],2.54*14,places=2)
                    self.assertAlmostEqual(pads["30"]["x"]-pads["1"]["x"],15.24*14,places=2)
                else:
                    self.assertAlmostEqual(pads["2"]["x"]-pads["1"]["x"],2.54*14,places=2)
                    self.assertAlmostEqual(pads["17"]["y"]-pads["1"]["y"],48.26*14,places=2)
                self.assertTrue(all(0<=v[axis]<=definition["size"]["w" if axis=="x" else "h"]
                                    for v in definition["pins"] for axis in ("x","y")))
                pinmap=json.loads((ROOT/"sources"/"kicad"/"module-symbol-pin-map.json").read_text())
                self.assertEqual({p["id"]:p["signal"] for p in board["pins"]},
                                 pinmap["parts"][ident]["pins"])
                self.assertEqual(board["artwork"]["pinoutRevision"],pinmap["revision"])
                self.assertEqual(board["powerPins"]["supply"],
                                 next(k for k,v in pinmap["parts"][ident]["pins"].items() if v=="+5V"))
                self.assertEqual(board["powerPins"]["ground"] in
                                 [k for k,v in pinmap["parts"][ident]["pins"].items() if v=="GND"],True)


    def test_reject_malformed_or_unmapped_pads(self):
        for s in ("not a footprint","(module fake (pad 1 thru_hole rect (at 0 0) (size 1 1))",
                  '(module empty (fp_line (start 0 0) (end 1 1)))'):
            with self.subTest(input=s):
                with self.assertRaises(ValueError):
                    converter.convert(s,"Test","test","https://example.com","revision")
    def test_no_execution_of_source(self):
        source='(module harmless (pad "1" thru_hole circle (at 0 0) (size 1 1) (drill 0.5)) (model "SHELL_COMMAND_MARKER"))'
        d=converter.convert(source,"Harmless","x","https://example.com","rev")
        self.assertEqual(len(d["pins"]),1)
        self.assertNotIn("SHELL_COMMAND_MARKER",json.dumps(d))
    def test_footprint_disjoint_pin_ids(self):
        source='(module repeated (pad 1 thru_hole circle (at 0 0) (size 1 1)) (pad 1 thru_hole circle (at 2 0) (size 1 1)))'
        with self.assertRaisesRegex(ValueError,"Repeated pad"):
            converter.convert(source,"Duplicate","x","https://example.com","rev")

if __name__=="__main__":
    unittest.main()
