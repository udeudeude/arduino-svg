"""Heltec V2 physical-source and agent contract regression."""
import copy
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import circuit_atlas as atlas


class HeltecV2Tests(unittest.TestCase):
    def setUp(self):
        self.diagram = json.loads((ROOT / "examples/hackerbox-0066-heltec-v2.json").read_text())

    def test_verified_36_header_vector_round_trip(self):
        self.assertEqual(atlas.validate(self.diagram), [])
        self.assertEqual(atlas.analyze(self.diagram), [])
        self.assertEqual(atlas.netlist(self.diagram)["isolatedPins"], 31)
        svg = atlas.render(self.diagram)
        self.assertIn("WiFi LoRa 32", svg)
        self.assertIn("not a component placement drawing", svg)
        self.assertIn("Circuit Atlas original diagram constructed from Heltec", svg)
        self.assertNotIn("<image", svg)
        self.assertEqual(atlas.extract_svg(svg), self.diagram)

    def test_3v3_to_ground_short_is_rejected(self):
        bad = copy.deepcopy(self.diagram)
        bad["connections"].append({
            "from": {"component": "heltec-v2", "pin": "J3-02"},
            "to": {"component": "heltec-v2", "pin": "J3-01"}
        })
        self.assertEqual(atlas.validate(bad), [])
        self.assertIn("POWER_SHORT", [i["code"] for i in atlas.analyze(bad)])

    def test_header_semantics(self):
        board=atlas.PARTS["heltec-lora32-v2"]
        pins={p["id"]:p for p in board["pins"]}
        for pin in pins.values():
            self.assertLessEqual(pin["x"],board["size"]["w"])
            self.assertLessEqual(pin["y"],board["size"]["h"])
        self.assertEqual(pins["J2-14"]["signal"],"15")
        self.assertIn("OLED SCL", pins["J2-14"]["role"])
        self.assertEqual(pins["J3-09"]["signal"],"35")
        self.assertIn("LoRa DIO1",pins["J3-09"]["role"])
        self.assertEqual(pins["J3-18"]["signal"],"21")


if __name__=="__main__":
    unittest.main()
