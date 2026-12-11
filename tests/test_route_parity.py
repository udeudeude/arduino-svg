"""End-to-end parity between browser routing and the Python agent harness."""
import json
import pathlib
import shutil
import subprocess
import sys
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas
from wire_routing import route_wires
from wire_crossings import decorate

class RouteParityTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"),"Node.js is required for browser/Python parity")
    def test_routes_and_visual_bridges_are_identical(self):
        output=subprocess.check_output(["node",str(ROOT/"tests"/"export_routes.mjs")],
                                       cwd=ROOT,text=True)
        reference=json.loads(output)
        for name,expected in reference.items():
            with self.subTest(example=name):
                data=json.loads((ROOT/"examples"/name).read_text())
                routes=route_wires(data["connections"],data["components"],atlas.PARTS)
                views=decorate(routes)
                actual=[{"points":[{"x":x,"y":y} for x,y in r["points"]],"routed":r["routed"],
                         "path":v["d"],"bridges":v["bridges"],"overlaps":v["overlaps"]}
                        for r,v in zip(routes,views)]
                self.assertEqual(actual,expected)

if __name__=="__main__":
    unittest.main()
