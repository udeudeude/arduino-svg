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
