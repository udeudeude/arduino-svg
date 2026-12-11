"""Python/browser parity tests for insulated wire-crossing glyphs."""
import json
import pathlib
import sys
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
from wire_crossings import decorate
from wire_routing import route_wire
import circuit_atlas as atlas

class CrossingTests(unittest.TestCase):
    def setUp(self):
        self.vertical={"points":[(100,0),(100,100)]}
        self.horizontal={"points":[(0,50),(200,50)]}

    def test_svg_bridge_and_footprint(self):
        view=decorate([self.vertical,self.horizontal])
        self.assertEqual(view[1]["d"],"M0 50 L92 50 Q100 34 108 50 L200 50")
        self.assertEqual(view[1]["arches"],["M92 50 Q100 34 108 50"])
        self.assertEqual(len(view[1]["bridges"]),1)
        self.assertEqual(len(view[1]["overlaps"]),0)

    def test_reverse_route(self):
        other={"points":[(200,50),(0,50)]}
        self.assertEqual(decorate([self.vertical,other])[1]["d"],
                         "M200 50 L108 50 Q100 34 92 50 L0 50")

    def test_overlapping_tracks_not_fake_junctions(self):
        other={"points":[(100,50),(100,150)]}
        view=decorate([self.vertical,other])[1]
        self.assertEqual(view["arches"],[])
        self.assertEqual(view["overlaps"][0]["length"],50)

    def test_short_shared_pin_stub_does_not_warn(self):
        shared=[{"points":[(0,0),(200,0)]},
                {"points":[(0,0),(28,0),(28,80)]}]
        self.assertEqual(decorate(shared)[1]["overlaps"],[])
        shared[1]["points"]=[(0,0),(130,0),(130,80)]
        self.assertEqual(decorate(shared)[1]["overlaps"][0]["length"],94)

    def test_near_pin_no_bridge(self):
        other={"points":[(95,50),(150,50)]}
        self.assertEqual(decorate([self.vertical,other])[1]["arches"],[])

    def test_two_crossings(self):
        wire={"points":[(150,0),(150,100)]}
        result=decorate([self.vertical,wire,self.horizontal])[2]
        self.assertEqual(len(result["arches"]),2)
        self.assertIn("Q150 34 158 50",result["d"])

class IntegrationTests(unittest.TestCase):
    def test_demo_exports_real_bridge_and_accurate_bounds(self):
        diagram=json.loads((ROOT/"examples"/"wire-bridges.json").read_text())
        self.assertEqual(atlas.validate(diagram),[])
        routes=[route_wire(wire,diagram["components"],atlas.PARTS,i)
                for i,wire in enumerate(diagram["connections"])]
        visuals=decorate(routes)
        self.assertTrue(all(route["routed"] for route in routes))
        self.assertEqual(sum(len(v["arches"]) for v in visuals),1)
        svg=atlas.render(diagram)
        self.assertIn('Q',svg)
        self.assertIn('stroke-width="8"',svg)
        self.assertIn(visuals[1]["d"],svg)
        import xml.etree.ElementTree as ET
        root=ET.fromstring(svg)
        x,y,w,h=map(float,root.attrib["viewBox"].split())
        for route in routes:
            for px,py in route["points"]:
                self.assertLessEqual(x+8,px)
                self.assertLessEqual(y+8,py)
                self.assertGreaterEqual(x+w-8,px)
                self.assertGreaterEqual(y+h-8,py)

if __name__=="__main__":
    unittest.main()
