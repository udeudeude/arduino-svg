import json
import pathlib
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas

class HarnessTests(unittest.TestCase):
    def setUp(self):
        self.data=json.loads((ROOT/"examples"/"led-circuit.json").read_text())
    def test_example_valid(self):
        self.assertEqual(atlas.validate(self.data),[])
    def test_render_is_svg(self):
        svg=atlas.render(self.data)
        root=ET.fromstring(svg)
        self.assertEqual(root.tag,"{http://www.w3.org/2000/svg}svg")
        self.assertEqual(len(root.findall("{http://www.w3.org/2000/svg}g")),3)
    def test_reject_unknown_pin(self):
        self.data["connections"][0]["from"]["pin"]="D99"
        self.assertTrue(any("unknown pin" in e for e in atlas.validate(self.data)))
    def test_reject_duplicate_component(self):
        self.data["components"][1]["id"]="board"
        self.assertTrue(any("duplicated" in e for e in atlas.validate(self.data)))
    def test_reject_invalid_color(self):
        self.data["connections"][0]["color"]="red;alert(1)"
        self.assertTrue(any("hex color" in e for e in atlas.validate(self.data)))
    def test_reject_nan(self):
        self.data["components"][0]["x"]=float("nan")
        self.assertTrue(any("finite" in e for e in atlas.validate(self.data)))

if __name__=="__main__":
    unittest.main()
