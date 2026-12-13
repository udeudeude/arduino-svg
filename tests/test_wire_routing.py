"""Regression tests for obstacle avoidance and SVG wire parity."""
import json
import pathlib
import sys
import unittest
import xml.etree.ElementTree as ET

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas
from wire_routing import route_wire, route_wires, overlap_length, clear_segment, CLEARANCE, svg_path

def load(name):
    return json.loads((ROOT/"examples"/name).read_text(encoding="utf-8"))

class RoutingTests(unittest.TestCase):
    def test_example_routes_without_crossing_components(self):
        for name in ("led-circuit.json","routing-obstacles.json"):
            with self.subTest(name=name):
                data=load(name)
                self.assertFalse(atlas.validate(data))
                for wire in data["connections"]:
                    route=route_wire(wire,data["components"],atlas.PARTS)
                    self.assertTrue(route["routed"],wire)
                    self.assertGreaterEqual(len(route["points"]),2)
                    # First and last segments are endpoint component escape stubs.
                    # Every middle segment avoids inflated component bounds.
                    rectangles=[]
                    for c in data["components"]:
                        size=atlas.PARTS[c["type"]]["size"]
                        rectangles.append((
                            c["x"]-CLEARANCE,c["y"]-CLEARANCE,
                            c["x"]+size["w"]+CLEARANCE,
                            c["y"]+size["h"]+CLEARANCE))
                    pts=route["points"]
                    for i in range(2,len(pts)-1):
                        self.assertTrue(clear_segment(pts[i-1],pts[i],rectangles),
                                        (wire,i,pts))
    def test_obstacle_really_requires_detour(self):
        data=load("routing-obstacles.json")
        route=route_wire(data["connections"][0],data["components"],atlas.PARTS)
        self.assertTrue(route["routed"])
        # Midpath is not the old three-leg wire crossing the breadboard.
        self.assertGreaterEqual(len(route["points"]),5)
        b=data["components"][1]
        top=b["y"]-CLEARANCE
        bottom=b["y"]+atlas.PARTS[b["type"]]["size"]["h"]+CLEARANCE
        self.assertTrue(any(y<=top or y>=bottom for _,y in route["points"][1:-1]))
    def test_parallel_wires_get_separate_lanes(self):
        data=load("routing-obstacles.json")
        routes=[route_wire(w,data["components"],atlas.PARTS,i)
                for i,w in enumerate(data["connections"])]
        self.assertTrue(all(route["routed"] for route in routes))
        # Both wires run around the lower edge of the breadboard;
        # their clearance channels must not sit on top of one another.
        first={y for _,y in routes[0]["points"]}
        second={y for _,y in routes[1]["points"]}
        obstacle=next(c for c in data['components'] if c['id']=='protoboard')
        bottom=obstacle['y']+atlas.PARTS[obstacle['type']]['size']['h']
        self.assertIn(bottom+CLEARANCE,first)
        self.assertIn(bottom+CLEARANCE+4,second)
        self.assertNotEqual(bottom+CLEARANCE,bottom+CLEARANCE+4)

    def test_fanout_reroutes_away_from_long_shared_segment(self):
        data=load("fanout-routing.json")
        independent=[route_wire(w,data["components"],atlas.PARTS,i)
                     for i,w in enumerate(data["connections"])]
        improved=route_wires(data["connections"],data["components"],atlas.PARTS)
        self.assertTrue(all(r["routed"] for r in improved))
        old_overlap=overlap_length(independent[1]["points"],[independent[0]])
        new_overlap=overlap_length(improved[1]["points"],[improved[0]])
        self.assertGreater(old_overlap,100)
        self.assertLess(new_overlap,old_overlap-100)
        self.assertGreater(new_overlap,0)  # The shared pin escape is unavoidable.
        self.assertIn('circuit-atlas-provenance',atlas.render(data))

    def test_overlapping_components_mark_fallback(self):
        data=load("routing-obstacles.json")
        data["components"][1]["x"]=260
        data["components"][1]["y"]=250
        # Right exit from Arduino is inside the breadboard's inflated box.
        route=route_wire(data["connections"][0],data["components"],atlas.PARTS)
        self.assertFalse(route["routed"])
        self.assertIn("L",svg_path(route["points"]))

    def test_routes_respect_component_labels(self):
        data=load("switch-dependent-short.json")
        routes=route_wires(data["connections"],data["components"],atlas.PARTS)
        self.assertTrue(all(r["routed"] for r in routes))
        board=next(c for c in data["components"] if c["id"]=="board")
        label=(board["x"],board["y"]-24,board["x"]+145,board["y"]-6)
        for route in routes:
            points=route["points"]
            for i in range(2,len(points)-1):
                self.assertTrue(clear_segment(points[i-1],points[i],[label]),
                                "A wire passed through the board label")

    def test_export_uses_detour(self):
        data=load("routing-obstacles.json")
        svg=atlas.render(data)
        root=ET.fromstring(svg)
        paths=root.findall(".//{http://www.w3.org/2000/svg}path")
        route=route_wire(data["connections"][0],data["components"],atlas.PARTS)
        self.assertTrue(any(p.attrib.get("d")==svg_path(route["points"]) for p in paths))
        self.assertIn('circuit-atlas-provenance',svg)

    def test_authored_wire_bends_and_blocked_fallback(self):
        data=load("waypoint-routing.json")
        route=route_wires(data["connections"],data["components"],atlas.PARTS)[0]
        self.assertTrue(route["routed"])
        self.assertIn((720,570),route["points"])
        svg=atlas.render(data)
        recovered=atlas.extract_svg(svg)
        self.assertEqual(recovered["connections"][0]["waypoints"],[{"x":720,"y":570}])
        data["connections"][0]["waypoints"]=[{"x":490,"y":360}]
        blocked=route_wires(data["connections"],data["components"],atlas.PARTS)[0]
        self.assertFalse(blocked["routed"])
        self.assertIn((490,360),blocked["points"])

if __name__=="__main__":
    unittest.main()
