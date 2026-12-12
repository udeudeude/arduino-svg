"""Regression tests for registry, agent harness and circuit topology."""
import copy
import json
import pathlib
import sys
import unittest
import xml.etree.ElementTree as ET

ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import circuit_atlas as atlas

class RegistryTests(unittest.TestCase):
    def test_version_and_component_counts(self):
        registry=atlas.REGISTRY
        self.assertEqual(registry["schemaVersion"],1)
        self.assertGreaterEqual(len(atlas.PARTS),7)
        self.assertEqual(len(atlas.PARTS["breadboard"]["pins"]),120)
    def test_all_pins_within_bounds_and_unique(self):
        for name,d in atlas.PARTS.items():
            ids=set()
            for pin in d["pins"]:
                with self.subTest(part=name,pin=pin["id"]):
                    self.assertNotIn(pin["id"],ids)
                    ids.add(pin["id"])
                    self.assertGreaterEqual(pin["x"],0)
                    self.assertGreaterEqual(pin["y"],0)
                    self.assertLessEqual(pin["x"],d["size"]["w"])
                    self.assertLessEqual(pin["y"],d["size"]["h"])
    def test_source_traced_populated_board_geometry_and_export(self):
        board=atlas.PARTS["uno-r3-populated"]
        self.assertEqual(board["artwork"]["license"],"CC-BY-SA-4.0")
        self.assertNotIn("reuseStatus",board["artwork"])
        self.assertEqual(board["artwork"]["representation"],"populated-board-illustration")
        self.assertEqual(len(board["pins"]),44)
        self.assertEqual(len(board["art"]),234)
        self.assertEqual(sum(s["tag"]=="text" for s in board["art"]),32)
        self.assertEqual(board["artwork"]["annotation"]["license"],"CC0-1.0")
        self.assertEqual(len(board["nets"]),8)
        pins={p["id"]:p for p in board["pins"]}
        self.assertAlmostEqual(pins["connector1"]["x"]-pins["connector0"]["x"],35.56,places=2)
        self.assertEqual(pins["connector87"]["signal"],"5V")
        self.assertEqual(pins["connector86"]["signal"],"3V3")
        self.assertIn(["connector40","connector46","connector87"],board["nets"])
        self.assertIn(["connector44","connector50","connector57","connector88","connector89"],board["nets"])
        self.assertTrue(all("transform" in shape["attrs"] for shape in board["art"]))
        diagram={"version":1,"components":[{"id":"board","type":"uno-r3-populated","x":20,"y":20}],"connections":[]}
        drawing=atlas.render(diagram)
        self.assertIn("Arduino official UNO R3 documentation vector",drawing)
        self.assertIn("CC-BY-SA-4.0",drawing)
        self.assertNotIn("permission-unresolved",drawing)
        self.assertNotIn("<image",drawing)
        self.assertEqual(atlas.extract_svg(drawing),diagram)

    def test_populated_board_power_nets_detect_shorts(self):
        diagram={"version":1,"components":[{"id":"board","type":"uno-r3-populated","x":20,"y":20}],
                 "connections":[{"from":{"component":"board","pin":"connector87"},
                                 "to":{"component":"board","pin":"connector44"}}]}
        self.assertEqual(atlas.validate(diagram),[])
        self.assertIn("POWER_SHORT",[issue["code"] for issue in atlas.analyze(diagram)])

    def test_breadboard_nets_are_disjoint_and_real(self):
        board=atlas.PARTS["breadboard"]
        pins={p["id"] for p in board["pins"]}
        seen=set()
        self.assertEqual(len(board["nets"]),22)
        for net in board["nets"]:
            self.assertGreaterEqual(len(net),2)
            for pin in net:
                self.assertIn(pin,pins)
                self.assertNotIn(pin,seen)
                seen.add(pin)
        self.assertEqual(seen,pins)
    def test_artwork_is_embed_safe(self):
        tags={"rect","circle","path","line","ellipse","polygon","polyline","text"}
        for name,d in atlas.PARTS.items():
            self.assertTrue(d["art"],name)
            self.assertTrue(d["artwork"]["license"])
            for shape in d["art"]:
                self.assertIn(shape["tag"],tags)
                self.assertIsInstance(shape["attrs"],dict)

class HarnessTests(unittest.TestCase):
    def setUp(self):
        self.data=json.loads((ROOT/"examples"/"led-circuit.json").read_text())
    def test_example_valid(self):
        self.assertEqual(atlas.validate(self.data),[])
        self.assertEqual(atlas.analyze(self.data),[])

    def test_wire_bend_validation(self):
        wire=self.data["connections"][0]
        wire["waypoints"]=[{"x":720,"y":570}]
        self.assertEqual(atlas.validate(self.data),[])
        for invalid in ([{"x":float("inf"),"y":0}],
                        [{"x":"400","y":0}], [{"x":0,"y":0}]*13,
                        [{"x":1000001,"y":0}],"not a list"):
            with self.subTest(value=str(invalid)[:50]):
                wire["waypoints"]=invalid
                self.assertTrue(any("waypoints" in error for error in atlas.validate(self.data)))
    def test_render_is_svg_and_has_components(self):
        svg=atlas.render(self.data)
        root=ET.fromstring(svg)
        self.assertEqual(root.tag,"{http://www.w3.org/2000/svg}svg")
        self.assertEqual(len(root.findall("{http://www.w3.org/2000/svg}g")),3)
        self.assertGreaterEqual(len(root.findall(".//{http://www.w3.org/2000/svg}rect")),3)
        self.assertIn("ATmega328P",svg)
        self.assertNotIn("<image",svg)
    def test_cli_svg_fits_content_and_retains_license_metadata(self):
        self.data["components"].append({"id":"package","type":"dip8","x":800,"y":500})
        svg=atlas.render(self.data)
        root=ET.fromstring(svg)
        self.assertIn("viewBox",root.attrib)
        self.assertNotEqual(root.attrib["viewBox"],"0 0 1000 700")
        self.assertIn("CC-BY-SA-4.0",svg)
        self.assertIn("circuit-atlas-provenance",svg)
        self.assertIn("KiCad official footprint library",svg)
        self.assertNotIn("<image",svg)
    def test_labels_are_escaped(self):
        self.data["components"][0]["label"]="<script>alert('x')</script>"
        svg=atlas.render(self.data)
        ET.fromstring(svg)
        self.assertNotIn("<script>",svg)
        self.assertIn("&lt;script&gt;",svg)
    def test_rotation_validation_and_svg_round_trip(self):
        from rotation import size, point
        for invalid in (-90,45,360,True,'90',None):
            with self.subTest(invalid=invalid):
                self.data['components'][1]['rotation']=invalid
                self.assertTrue(atlas.validate(self.data))
        self.data['components'][1]['rotation']=90.0
        self.assertEqual(atlas.validate(self.data),[])
        part=self.data['components'][1]
        part['rotation']=90
        part['label']='Turned resistor'
        d=atlas.PARTS[part['type']]
        self.assertEqual(size(part,d),(d['size']['h'],d['size']['w']))
        p=d['pins'][0]
        self.assertEqual(point(part,p,d),(part['x']+d['size']['h']-p['y'],part['y']+p['x']))
        svg=atlas.render(self.data)
        root=ET.fromstring(svg)
        ns={'s':'http://www.w3.org/2000/svg'}
        group=next(g for g in root.findall('s:g',ns) if g.get('data-part-id')=='resistor1')
        self.assertIn('rotate(90)',group.get('transform'))
        caption=next(t for t in root.findall('s:text',ns) if t.text=='Turned resistor')
        self.assertEqual(caption.get('x'),str(part['x']))
        self.assertEqual(atlas.extract_svg(svg),self.data)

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
    def test_reject_unhashable_and_invalid_types(self):
        self.data["components"][0]["type"]=["uno"]
        self.assertTrue(atlas.validate(self.data))
    def test_reject_self_wire_and_duplicates(self):
        self.data["connections"]=[{"from":{"component":"board","pin":"D13"},
                                   "to":{"component":"board","pin":"D13"}}]
        self.assertTrue(any("itself" in e for e in atlas.validate(self.data)))
        self.data["connections"]=[self.data["connections"][0]]*2
        self.assertTrue(any("duplicates" in e for e in atlas.validate(self.data)))
    def test_agent_netlist_has_three_connected_nets(self):
        graph=atlas.netlist(self.data)
        self.assertEqual(len(graph["nets"]),3)
        endpoint_sets=[{(p["component"],p["pin"]) for p in net["members"]}
                       for net in graph["nets"]]
        self.assertIn({("board","D13"),("resistor1","1")},endpoint_sets)
        self.assertIn({("resistor1","2"),("lamp","A")},endpoint_sets)
    def test_agent_netlist_expands_breadboard_bus(self):
        self.data["components"].append({"id":"bb","type":"breadboard","x":200,"y":250})
        self.data["connections"].append(
            {"from":{"component":"board","pin":"5V"},"to":{"component":"bb","pin":"P1"}})
        graph=atlas.netlist(self.data)
        matching=[n for n in graph["nets"]
                  if {"component":"board","pin":"5V"} in n["members"]]
        self.assertEqual(len(matching),1)
        self.assertTrue(all({"component":"bb","pin":f"P{i}"} in matching[0]["members"]
                            for i in range(1,11)))
    def test_agent_netlist_rejects_invalid_endpoints(self):
        self.data["connections"][0]["from"]["pin"]="D999"
        with self.assertRaises(ValueError):
            atlas.netlist(self.data)
    def test_detect_direct_power_short(self):
        self.data["connections"]=[{"from":{"component":"board","pin":"5V"},
                                   "to":{"component":"board","pin":"GND"}}]
        self.assertEqual(atlas.analyze(self.data)[0]["code"],"POWER_SHORT")
    def test_detect_short_via_breadboard_bus(self):
        self.data["components"].append({"id":"bb","type":"breadboard","x":300,"y":300})
        self.data["connections"]=[
            {"from":{"component":"board","pin":"5V"},"to":{"component":"bb","pin":"P1"}},
            {"from":{"component":"board","pin":"GND"},"to":{"component":"bb","pin":"P10"}}
        ]
        self.assertEqual(atlas.analyze(self.data)[0]["code"],"POWER_SHORT")
        self.data["connections"][1]["to"]["pin"]="N10"
        self.assertEqual(atlas.analyze(self.data),[])

    def test_physical_arduino_pad_signal_continuity_and_power_short(self):
        for kind,supply,ground,power_group in (
                ("uno-r3-connector","5","6",{"6","7","29"}),
                ("nano-connector","27","4",{"4","29"})):
            with self.subTest(board=kind):
                diagram={"version":1,"components":[
                    {"id":"physical","type":kind,"x":40,"y":40}
                ],"connections":[]}
                self.assertEqual(atlas.analyze(diagram),[])
                groups=[{member["pin"] for member in group["members"]}
                        for group in atlas.netlist(diagram)["nets"]]
                self.assertIn(power_group,groups,
                    "Ground pad contacts must share a single electrical net")
                diagram["connections"]=[{
                    "from":{"component":"physical","pin":supply},
                    "to":{"component":"physical","pin":ground}
                }]
                self.assertEqual(atlas.analyze(diagram)[0]["code"],"POWER_SHORT")
                self.assertIn("pinoutSourceUrl",atlas.PARTS[kind]["artwork"])

    def test_physical_arduino_bare_led_warning(self):
        document={"version":1,"components":[
            {"id":"physical","type":"nano-connector","x":40,"y":40},
            {"id":"lamp","type":"led","x":430,"y":40}
        ],"connections":[
            {"from":{"component":"physical","pin":"27"},"to":{"component":"lamp","pin":"A"}},
            {"from":{"component":"physical","pin":"4"},"to":{"component":"lamp","pin":"K"}}
        ]}
        self.assertEqual([i["code"] for i in atlas.analyze(document)],
                         ["LED_NO_LIMITING_RESISTOR"])

    def test_bare_led_without_resistor_warning(self):
        unsafe=json.loads((ROOT/"examples"/"unsafe-led.json").read_text())
        self.assertEqual(atlas.validate(unsafe),[])
        self.assertEqual([issue["code"] for issue in atlas.analyze(unsafe)],
                         ["LED_NO_LIMITING_RESISTOR"])
        # A component between LED and supply breaks the direct-net condition.
        self.assertEqual(atlas.analyze(self.data),[])

    def test_reversed_led_supply_warning(self):
        unsafe=json.loads((ROOT/"examples"/"unsafe-led.json").read_text())
        unsafe["connections"][0]["to"]["pin"]="K"
        unsafe["connections"][1]["from"]["pin"]="A"
        self.assertEqual(atlas.analyze(unsafe)[0]["code"],"LED_REVERSED")

    def test_short_supersedes_bare_led_warning(self):
        unsafe=json.loads((ROOT/"examples"/"unsafe-led.json").read_text())
        unsafe["connections"].append(
            {"from":{"component":"board","pin":"5V"},
             "to":{"component":"board","pin":"GND"}})
        self.assertEqual([issue["code"] for issue in atlas.analyze(unsafe)],
                         ["POWER_SHORT"])



    def test_switch_dependent_faults(self):
        diagram = json.loads((ROOT/"examples"/"switch-dependent-short.json").read_text())
        self.assertEqual(atlas.validate(diagram), [])
        issues = atlas.analyze(diagram)
        self.assertEqual([i["code"] for i in issues], ["SWITCH_POWER_SHORT"])
        self.assertIn("pressing sw-a and sw-b", issues[0]["message"])
        # Resistors are never interpreted as direct net connections.
        diagram["components"].append({"id":"res","type":"resistor","x":875,"y":310})
        diagram["connections"][2]["from"] = {"component":"res","pin":"2"}
        diagram["connections"].append({
            "from":{"component":"sw-b","pin":"2"},
            "to":{"component":"res","pin":"1"}})
        self.assertEqual(atlas.analyze(diagram), [])

    def test_switched_led_hazard_requires_both_buttons(self):
        diagram=json.loads((ROOT/"examples"/"switch-led-hazard.json").read_text())
        self.assertEqual(atlas.validate(diagram),[])
        issues=atlas.analyze(diagram)
        self.assertEqual([issue["code"] for issue in issues],
                         ["SWITCH_LED_NO_LIMITING_RESISTOR"])
        self.assertIn("pressing sw-a and sw-b",issues[0]["message"])
        self.assertNotIn("SWITCH_POWER_SHORT",[issue["code"] for issue in issues])
        # A resistor inserted in either branch blocks the conditional rule.
        diagram["components"].append({"id":"limiter","type":"resistor","x":650,"y":500})
        diagram["connections"][1]["to"]={"component":"limiter","pin":"1"}
        diagram["connections"].append({
            "from":{"component":"limiter","pin":"2"},
            "to":{"component":"lamp","pin":"A"}})
        self.assertEqual(atlas.analyze(diagram),[])

    def test_official_populated_nano_vectors_and_electrical_pads(self):
        component=atlas.PARTS["nano-populated"]
        mechanical=atlas.PARTS["nano-connector"]
        self.assertEqual(component["pins"],mechanical["pins"])
        self.assertEqual(component["nets"],mechanical["nets"])
        self.assertEqual(component["powerPins"],mechanical["powerPins"])
        self.assertEqual(len(component["art"]),125)
        self.assertEqual(sum(x["tag"]=="path" for x in component["art"]),95)
        self.assertEqual(sum(x["tag"]=="text" for x in component["art"]),30)
        self.assertEqual(component["artwork"]["license"],"CC-BY-SA-4.0")
        diagram={"version":1,"components":[{"id":"nano","type":"nano-populated","x":50,"y":50}],
                 "connections":[{"from":{"component":"nano","pin":"27"},
                                 "to":{"component":"nano","pin":"4"}}]}
        self.assertEqual([issue["code"] for issue in atlas.analyze(diagram)],["POWER_SHORT"])
        svg=atlas.render(diagram)
        self.assertIn("Arduino official Nano documentation vector",svg)
        self.assertIn("circuit-atlas-document",svg)
        self.assertEqual(atlas.extract_svg(svg),diagram)
        self.assertNotIn("<image",svg)

    def test_svg_document_roundtrips_pins_and_circuit(self):
        original=json.loads((ROOT/"examples"/"board-footprints.json").read_text())
        svg=atlas.render(original)
        self.assertIn('id="circuit-atlas-document"',svg)
        self.assertEqual(atlas.extract_svg(svg),original)
        self.assertEqual(atlas.portable_envelope(original)["registrySchemaVersion"],1)
        self.assertEqual(len(atlas.extract_svg(svg)["components"]),2)

    def test_svg_rejects_stale_connector_positions(self):
        original=json.loads((ROOT/"examples"/"led-circuit.json").read_text())
        svg=atlas.render(original)
        root=ET.fromstring(svg)
        metadata=next(e for e in root if e.attrib.get("id")=="circuit-atlas-document")
        envelope=json.loads(metadata.text)
        envelope["connectorGeometry"]["uno"][0][1]+=0.1
        metadata.text=json.dumps(envelope)
        with self.assertRaisesRegex(ValueError,"Connector geometry"):
            atlas.extract_svg(ET.tostring(root,encoding="unicode"))

    def test_svg_rejects_semantic_or_license_drift(self):
        original=json.loads((ROOT/"examples"/"board-footprints.json").read_text())
        root=ET.fromstring(atlas.render(original))
        metadata=next(e for e in root if e.get("id")=="circuit-atlas-document")
        envelope=json.loads(metadata.text)
        self.assertEqual(envelope["envelopeVersion"],2)
        self.assertEqual(set(envelope["componentContracts"]),{
            p["type"] for p in original["components"]})
        kind=original["components"][0]["type"]
        for category, mutate in (
            ("pin signal", lambda d: d["pinSemantics"][0].__setitem__(1, "GND-CHANGED")),
            ("hidden electrical bus", lambda d: d["conductiveNets"].append(["1","2"])),
            ("power contact", lambda d: d.__setitem__("powerPins", [] if d["powerPins"] else ["1"])),
            ("mechanical size", lambda d: d["size"].__setitem__("w", d["size"]["w"]+1)),
            ("source license", lambda d: d["artwork"].__setitem__("license", "CC0-CHANGED")),
        ):
            with self.subTest(category=category):
                changed=json.loads(json.dumps(envelope))
                mutate(changed["componentContracts"][kind])
                metadata.text=json.dumps(changed)
                with self.assertRaisesRegex(ValueError,"Component definitions differ"):
                    atlas.extract_svg(ET.tostring(root,encoding="unicode"))
        # The old envelope remains readable, but offers only pin-geometry
        # compatibility checking; the stronger contract is v2-only.
        legacy=json.loads(json.dumps(envelope))
        legacy["envelopeVersion"]=1
        legacy.pop("componentContracts")
        metadata.text=json.dumps(legacy)
        self.assertEqual(atlas.extract_svg(ET.tostring(root,encoding="unicode")),original)

    def test_svg_rejects_untrusted_or_legacy_markup(self):
        sample=atlas.render(self.data)
        with self.assertRaisesRegex(ValueError,"entity declarations"):
            atlas.extract_svg('<!DOCTYPE svg [<!ENTITY example "x">]>'+sample)
        with self.assertRaisesRegex(ValueError,"diagram metadata"):
            atlas.extract_svg(sample.replace('id="circuit-atlas-document"','id="legacy-document"'))
        with self.assertRaises(ValueError):
            atlas.extract_svg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
        with self.assertRaises(ValueError):
            atlas.extract_svg('<html></html>')

    def test_svg_rejects_corrupt_embedded_connection(self):
        root=ET.fromstring(atlas.render(self.data))
        metadata=next(e for e in root if e.attrib.get("id")=="circuit-atlas-document")
        envelope=json.loads(metadata.text)
        envelope["diagram"]["connections"][0]["from"]["pin"]="D998"
        metadata.text=json.dumps(envelope)
        with self.assertRaisesRegex(ValueError,"Invalid embedded diagram"):
            atlas.extract_svg(ET.tostring(root,encoding="unicode"))


if __name__=="__main__":
    unittest.main()
