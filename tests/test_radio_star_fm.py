"""HackerBox 0066 FM: no false mechanical or electrical promises."""
import json
import pathlib
import sys
import unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas

class RadioStarTests(unittest.TestCase):
    def setUp(self):
        self.document=json.loads((ROOT/"examples/hackerbox-0066-fm-functional.json").read_text())
    def test_safe_editable_reference(self):
        self.assertEqual(atlas.validate(self.document),[])
        self.assertEqual(atlas.analyze(self.document),[])
        self.assertEqual(atlas.netlist(self.document)["isolatedPins"],0)
        self.assertEqual(self.document["connections"],[])
        svg=atlas.render(self.document)
        self.assertIn("TEA5767",svg)
        self.assertIn("8051 controller",svg)
        self.assertIn("No contacts registered",svg)
        self.assertNotIn("<image",svg)
        self.assertEqual(atlas.extract_svg(svg),self.document)
    def test_no_pretend_connector(self):
        board=atlas.PARTS['hackerbox-0066-fm-functional']
        self.assertFalse(board['pins'])
        self.assertNotIn('physical',board)
        self.assertNotIn('powerPins',board)
        self.assertNotIn('nets',board)
        self.assertEqual(board['artwork']['license'],'CC0-1.0')
        self.assertIn('unverified',board['artwork']['accuracy'])

if __name__=='__main__':
    unittest.main()
