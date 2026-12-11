#!/usr/bin/env python3
"""Circuit Atlas agent harness: validate, inspect, analyze, and render diagram JSON."""
import argparse
import html
import json
import math
import pathlib
import sys
import xml.etree.ElementTree as ET

from wire_routing import route_wire, route_wires, svg_path
from wire_crossings import decorate

ROOT = pathlib.Path(__file__).resolve().parents[1]
REGISTRY = json.loads((ROOT / "registry" / "components.json").read_text(encoding="utf-8"))
PARTS = REGISTRY["components"]
SVG_NS = "http://www.w3.org/2000/svg"

def _number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)

def _endpoint(endpoint, parts_by_id, where, errors):
    if not isinstance(endpoint, dict):
        errors.append(where + " must be an object")
        return None
    name = endpoint.get("component")
    pin = endpoint.get("pin")
    if not isinstance(name, str) or name not in parts_by_id:
        errors.append(where + " references unknown component")
        return None
    kind = parts_by_id[name].get("type")
    if kind not in PARTS or not isinstance(pin, str) or pin not in {p["id"] for p in PARTS[kind]["pins"]}:
        errors.append(where + " references unknown pin")
        return None
    return (name, pin)

def validate(data):
    """Return a list of fatal structural problems. No electrical safety guarantee."""
    errors = []
    if not isinstance(data, dict):
        return ["Root must be an object"]
    if data.get("version") != 1:
        errors.append("version must be 1")
    components = data.get("components")
    connections = data.get("connections")
    if not isinstance(components, list):
        return errors + ["components must be an array"]
    if not isinstance(connections, list):
        return errors + ["connections must be an array"]
    by_id = {}
    for i, component in enumerate(components):
        where = f"components[{i}]"
        if not isinstance(component, dict):
            errors.append(where + " must be an object")
            continue
        name = component.get("id")
        kind = component.get("type")
        if not isinstance(name, str) or not name:
            errors.append(where + ".id must be a nonempty string")
        elif name in by_id:
            errors.append(where + ".id is duplicated")
        if not isinstance(kind, str) or kind not in PARTS:
            errors.append(where + ".type is unsupported")
        for axis in ("x", "y"):
            if not _number(component.get(axis)):
                errors.append(where + "." + axis + " must be finite")
        if "label" in component and not isinstance(component["label"], str):
            errors.append(where + ".label must be a string")
        if isinstance(name, str) and name and isinstance(kind, str) and kind in PARTS:
            by_id[name] = component
    edges = set()
    for i, wire in enumerate(connections):
        where = f"connections[{i}]"
        if not isinstance(wire, dict):
            errors.append(where + " must be an object")
            continue
        endpoints = [
            _endpoint(wire.get(side), by_id, where + "." + side, errors)
            for side in ("from", "to")
        ]
        if all(e is not None for e in endpoints):
            if endpoints[0] == endpoints[1]:
                errors.append(where + " connects a pin to itself")
            edge = tuple(sorted(endpoints))
            if edge in edges:
                errors.append(where + " duplicates a connection")
            edges.add(edge)
        color = wire.get("color", "#c45138")
        if not isinstance(color, str) or not (
            len(color) in (4, 7) and color.startswith("#")
            and all(ch in "0123456789abcdefABCDEF" for ch in color[1:])
        ):
            errors.append(where + ".color must be a hex color")
    return errors

def netlist(data):
    """List deterministic connected nets, including implicit breadboard buses.

    Components such as resistors and diodes keep their opposite terminals on
    distinct nets; only explicit wires and declared conductive strips merge.
    Single unconnected pins are counted but omitted from the verbose listing.
    """
    problems = validate(data)
    if problems:
        raise ValueError("\\n".join(problems))
    parent = {}
    def find(k):
        parent.setdefault(k,k)
        if parent[k] != k:
            parent[k] = find(parent[k])
        return parent[k]
    def union(a,b):
        parent[find(a)] = find(b)
    for component in data["components"]:
        for pin in PARTS[component["type"]]["pins"]:
            find((component["id"],pin["id"]))
        for bus in PARTS[component["type"]].get("nets",[]):
            for pin in bus[1:]:
                union((component["id"],bus[0]),(component["id"],pin))
    for wire in data["connections"]:
        a,b=wire["from"],wire["to"]
        union((a["component"],a["pin"]),(b["component"],b["pin"]))
    groups={}
    for endpoint in sorted(parent):
        groups.setdefault(find(endpoint),[]).append(endpoint)
    connected=sorted((sorted(members) for members in groups.values() if len(members)>1),
                     key=lambda m:m[0])
    return {
        "nets":[{"id":f"N{i+1}","members":[{"component":c,"pin":p} for c,p in members]}
                for i,members in enumerate(connected)],
        "isolatedPins":sum(len(g)==1 for g in groups.values())
    }


def analyze(data):
    """Conservative diagnostics: direct supply shorts and bare LEDs across supply rails."""
    problems = validate(data)
    if problems:
        return [{"severity":"error","code":"INVALID","message":item} for item in problems]
    parent = {}
    def root(node):
        parent.setdefault(node, node)
        if parent[node] != node:
            parent[node] = root(parent[node])
        return parent[node]
    def union(a, b):
        parent[root(a)] = root(b)
    for wire in data["connections"]:
        a, b = wire["from"], wire["to"]
        union((a["component"], a["pin"]), (b["component"], b["pin"]))
    for part in data["components"]:
        for net in PARTS[part["type"]].get("nets", []):
            for pin in net[1:]:
                union((part["id"], net[0]), (part["id"], pin))
    errors = []
    boards = [part for part in data["components"]
              if part["type"] == "uno" or PARTS[part["type"]].get("powerPins")]
    def power_pins(part):
        return PARTS[part["type"]].get("powerPins", {"supply":"5V","ground":"GND"})
    for board in boards:
        if root((board["id"], power_pins(board)["supply"])) == root((board["id"], power_pins(board)["ground"])):
            errors.append({"severity":"error","code":"POWER_SHORT",
                           "message":f"Board {board['id']}: 5V and GND are joined by wires or breadboard buses."})
    for led in (part for part in data["components"] if part["type"] == "led"):
        anode, cathode = root((led["id"], "A")), root((led["id"], "K"))
        for board in boards:
            supply = root((board["id"], power_pins(board)["supply"]))
            ground = root((board["id"], power_pins(board)["ground"]))
            if supply == ground:
                continue
            if anode == supply and cathode == ground:
                errors.append({"severity":"warning","code":"LED_NO_LIMITING_RESISTOR",
                               "message":f"Bare LED {led['id']} is directly across {board['id']} 5V and GND without a series current-limiting resistor."})
                break
            if anode == ground and cathode == supply:
                errors.append({"severity":"warning","code":"LED_REVERSED",
                               "message":f"LED {led['id']} is reverse-connected across {board['id']} 5V and GND (anode at GND)."})
                break
    return errors

def _attrs(attrs):
    return " ".join(f'{html.escape(str(k), quote=True)}="{html.escape(str(v), quote=True)}"'
                    for k, v in attrs.items())

def _svg_element(shape):
    tag = shape["tag"]
    if tag not in {"rect","circle","path","line","ellipse","polygon","polyline","text"}:
        raise ValueError(f"Unsupported artwork element: {tag}")
    attrs = _attrs(shape["attrs"])
    if tag == "text":
        return f"<text {attrs}>{html.escape(shape.get('text',''))}</text>"
    return f"<{tag} {attrs}/>"


def portable_envelope(data):
    """Pack the editable circuit alongside exact connector geometry used to draw it."""
    kinds = sorted({part["type"] for part in data["components"]})
    return {
        "format": "circuit-atlas/diagram+json",
        "envelopeVersion": 1,
        "registrySchemaVersion": REGISTRY["schemaVersion"],
        "connectorGeometry": {
            kind: [[p["id"], p["x"], p["y"]] for p in PARTS[kind]["pins"]]
            for kind in kinds
        },
        "diagram": data,
    }


def extract_svg(source):
    """Read a Circuit Atlas SVG as inert XML and recover its validated circuit.

    Arbitrary SVG shapes are never executed or treated as circuit connections.
    Vector modifications in another editor do not change the embedded diagram.
    """
    if not isinstance(source, str) or len(source) > 10_000_000:
        raise ValueError("SVG exceeds 10 MB import limit")
    if __import__("re").search(r"<!\\s*(?:DOCTYPE|ENTITY)\\b", source, __import__("re").I):
        raise ValueError("Document types and entity declarations are not supported")
    try:
        root = ET.fromstring(source)
    except ET.ParseError as exc:
        raise ValueError("Malformed SVG XML: " + str(exc)) from exc
    if root.tag != "{" + SVG_NS + "}svg":
        raise ValueError("Input is not an SVG document")
    metadata = [e for e in root.iter("{" + SVG_NS + "}metadata")
                if e.get("id") == "circuit-atlas-document"]
    if len(metadata) != 1:
        raise ValueError("Missing unique Circuit Atlas diagram metadata; legacy vector-only SVG cannot be reimported")
    try:
        envelope = json.loads(metadata[0].text or "")
    except (json.JSONDecodeError, TypeError) as exc:
        raise ValueError("Invalid Circuit Atlas diagram metadata") from exc
    if not isinstance(envelope, dict) or envelope.get("format") != "circuit-atlas/diagram+json" \\
            or envelope.get("envelopeVersion") != 1 \\
            or envelope.get("registrySchemaVersion") != REGISTRY["schemaVersion"]:
        raise ValueError("Unsupported Circuit Atlas SVG metadata or registry version")
    diagram = envelope.get("diagram")
    problems = validate(diagram)
    if problems:
        raise ValueError("Invalid embedded diagram: " + "; ".join(problems))
    actual = portable_envelope(diagram)["connectorGeometry"]
    if envelope.get("connectorGeometry") != actual:
        raise ValueError("Connector geometry differs from installed registry; wires might shift")
    return diagram


def load_diagram(path):
    """Load either plain JSON or a reversible Circuit Atlas SVG."""
    file = pathlib.Path(path)
    if file.stat().st_size > 10_000_000:
        raise ValueError("Input exceeds 10 MB import limit")
    source = file.read_text(encoding="utf-8")
    return extract_svg(source) if file.suffix.lower() == ".svg" else json.loads(source)

def render(data):
    """Render fully embedded, editable vector geometry. No external asset dependency."""
    errors = validate(data)
    if errors:
        raise ValueError("\n".join(errors))
    # Include detours outside all component bounds to avoid clipped SVG wires.
    routes = route_wires(data["connections"], data["components"], PARTS)
    visuals = decorate(routes)
    if data["components"]:
        left = min(part["x"] for part in data["components"])
        top = min(part["y"] for part in data["components"])
        right = max(part["x"] + PARTS[part["type"]]["size"]["w"] for part in data["components"])
        bottom = max(part["y"] + PARTS[part["type"]]["size"]["h"] for part in data["components"])
        for route in routes:
            for px, py in route["points"]:
                left=min(left,px)
                top=min(top,py)
                right=max(right,px)
                bottom=max(bottom,py)
        x, y = math.floor(left-58), math.floor(top-58)
        w, h = math.ceil(max(280,right-left+116)), math.ceil(max(230,bottom-top+116))
    else:
        x, y, w, h = 0, 0, 1000, 700
    out = [f'<svg xmlns="{SVG_NS}" viewBox="{x} {y} {w} {h}" width="{w}" height="{h}">',
           '<title>Circuit Atlas diagram</title>',
           f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#f7f8fa"/>']
    # Self-contained licensing and provenance records travel with the exported SVG.
    used = sorted({part["type"] for part in data["components"]})
    credits = [{"part":key, **PARTS[key]["artwork"]} for key in used]
    out.append('<metadata id="circuit-atlas-provenance">' +
               html.escape(json.dumps({"generator":"Circuit Atlas", "assets":credits},ensure_ascii=False)) +
               '</metadata>')
    out.append('<metadata id="circuit-atlas-document">' +
               html.escape(json.dumps(portable_envelope(data),ensure_ascii=False,separators=(",",":"))) +
               '</metadata>')
    for index, wire in enumerate(data["connections"]):
        route = routes[index]
        visual = visuals[index]
        d = visual["d"]
        color = wire.get("color","#c45138") if route["routed"] else "#dd5e47"
        dash = ' stroke-dasharray="7 5"' if not route["routed"] else ""
        # Back the bridge arcs with canvas color to visibly separate crossings.
        for arc in visual["arches"]:
            out.append(f'<path d="{arc}" stroke="#f7f8fa" stroke-width="8" stroke-linecap="round" fill="none"/>')
        out.append(f'<path d="{d}" stroke="{color}" stroke-width="3" stroke-linejoin="round" fill="none"{dash}/>')
    for part in data["components"]:
        definition = PARTS[part["type"]]
        out.append(f'<g data-part-id="{html.escape(part["id"],quote=True)}" transform="translate({part["x"]} {part["y"]})">')
        out.extend(_svg_element(shape) for shape in definition["art"])
        if part.get("label"):
            out.append(f'<text x="0" y="-10" font-size="12" fill="#243a45" font-family="system-ui,Arial,sans-serif">{html.escape(part["label"])}</text>')
        for pin in definition["pins"]:
            # KiCad-derived art includes real pads and drill holes; don't mask them
            # with the editor's generic connector dots.
            if definition.get("pinDisplay") == "none":
                continue
            hole = part["type"] == "breadboard"
            fill = ("#cd5952" if pin.get("role") == "rail+" else
                    "#4d7faf" if pin.get("role") == "rail-" else
                    "#40505a" if hole else "#f8cb67")
            stroke = "#c6cdc8" if hole else "#624e2e"
            out.append(f'<circle cx="{pin["x"]}" cy="{pin["y"]}" r="{3.4 if hole else 4}" fill="{fill}" stroke="{stroke}" stroke-width="{1 if hole else 1.3}" data-pin="{html.escape(pin["id"],quote=True)}"/>')
            if part["type"] == "uno":
                x = pin["x"] - 37 if pin["x"] > 100 else pin["x"] + 12
                out.append(f'<text x="{x}" y="{pin["y"]+4}" font-size="10" fill="#fff" font-family="system-ui,Arial,sans-serif">{pin["id"]}</text>')
        out.append("</g>")
    out.append("</svg>")
    return "\n".join(out) + "\n"

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("catalog","pins","describe","netlist","validate","analyze","routes","render","extract"))
    parser.add_argument("file", nargs="?", help="Diagram JSON or Circuit Atlas SVG path")
    parser.add_argument("-o", "--output", help="Write rendered SVG here")
    args = parser.parse_args()
    if args.command == "catalog":
        print(json.dumps({part_id: {"name": item["name"], "category": item["category"], "pins": len(item["pins"])}
                          for part_id, item in PARTS.items()}, indent=2))
        return 0
    if args.command == "pins":
        print(json.dumps({part_id: item["pins"] for part_id, item in PARTS.items()}, indent=2))
        return 0
    if args.command == "describe":
        if args.file not in PARTS:parser.error("Provide a valid component ID (see catalog)")
        item=PARTS[args.file]
        print(json.dumps({"id":args.file,"name":item["name"],"category":item["category"],
                          "subtitle":item.get("subtitle"),"size":item["size"],
                          "pins":item["pins"],"nets":item.get("nets",[]),
                          "artwork":item["artwork"]},indent=2))
        return 0
    if not args.file:
        parser.error("Diagram JSON or Circuit Atlas SVG path required")
    try:
        data = load_diagram(args.file)
        errors = validate(data)
        if errors:
            for error in errors:
                print("ERROR:", error, file=sys.stderr)
            return 1
        if args.command == "extract":
            content = json.dumps(data, indent=2, ensure_ascii=False) + "\\n"
            if args.output:
                pathlib.Path(args.output).write_text(content,encoding="utf-8")
                print(args.output)
            else:
                sys.stdout.write(content)
        elif args.command == "validate":
            print(f"Valid diagram: {len(data['components'])} components, {len(data['connections'])} connections")
        elif args.command == "netlist":
            print(json.dumps(netlist(data), indent=2))
        elif args.command == "analyze":
            warnings = analyze(data)
            print(json.dumps(warnings, indent=2))
            return 1 if any(x["severity"] == "error" for x in warnings) else 0
        elif args.command == "routes":
            routed=route_wires(data["connections"],data["components"],PARTS)
            visuals=decorate(routed)
            print(json.dumps({"wires":[{
                "index":i,"from":wire["from"],"to":wire["to"],
                "points":route["points"],"routed":route["routed"],
                "path":visual["d"],"bridges":visual["bridges"],
                "overlaps":visual["overlaps"]
            } for i,(wire,route,visual)
              in enumerate(zip(data["connections"],routed,visuals))]}, indent=2))
        else:
            content = render(data)
            if args.output:
                pathlib.Path(args.output).write_text(content, encoding="utf-8")
                print(args.output)
            else:
                sys.stdout.write(content)
        return 0
    except (OSError, ValueError, TypeError) as exc:
        print("ERROR:", exc, file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
