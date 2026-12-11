# Component registry contract

The shared source of truth is `registry/components.json`. Both `app.js` and
`tools/circuit_atlas.py` read the same file. This avoids the dangerous
possibility of a visual pad and the harness pin location disagreeing.

## Structure

```json
{
  "schemaVersion": 1,
  "components": {
    "resistor": {
      "name": "Resistor",
      "category": "Passives",
      "size": {"w": 110, "h": 55},
      "render": "original-vector",
      "artwork": {
        "source": "Circuit Atlas original artwork",
        "license": "CC0-1.0",
        "accuracy": "illustrative; not a mechanical drawing"
      },
      "pins": [
        {"id": "1", "x": 5, "y": 27, "role": "passive"},
        {"id": "2", "x": 105, "y": 27, "role": "passive"}
      ],
      "art": [
        {"tag": "line", "attrs": {"x1": 5, "y1": 27, "x2": 25, "y2": 27, "stroke": "#8c9a9d"}}
      ]
    }
  }
}
```

This is illustrative; the actual resistor contains several additional vector
shapes. The `art` array contains SVG primitives, including `rect`, `circle`,
`path`, `line`, and `text`. Attribute values are serialized safely as XML.
No scripts, external images or HTML are permitted in the artwork format.

- `size`: the component's bounding region in local SVG user units.
- `pins`: connector centers relative to its top-left coordinate, with stable
  case-sensitive names.
- `role`: helpful electrical/visual semantics, but not yet comprehensive
  voltage, polarity, or pin capability rules.
- `art`: original, editable geometry embedded in standalone SVG output.
- `artwork`: provenance and accuracy declaration for every entry.
- `nets` (optional): groups of pins joined *internally* by an ideal conductor.
  They can model the copper strips inside a breadboard. Do not put resistor,
  diode, or switch terminals in the same net: that would incorrectly imply
  that they are continuously shorted together.

Never silently change a pin location in a published component variant. For
mechanically accurate artwork, register exact reference geometry and pin
locations together, with a versioned source citation. Eventually, we should
make diagram documents pin a registry revision or content hash.

## Diagram format, version 1

```json
{
  "version": 1,
  "components": [
    {"id": "board", "type": "uno", "x": 95, "y": 95},
    {"id": "lamp", "type": "led", "x": 470, "y": 130, "label": "D13 indicator"}
  ],
  "connections": [
    {
      "from": {"component": "board", "pin": "D13"},
      "to": {"component": "lamp", "pin": "A"},
      "color": "#c45138"
    }
  ]
}
```

Pin IDs are electrical identity; artwork coordinates are a rendering concern.
The web editor preserves legacy version-1 documents from the initial prototype.

## Electrical diagnostics

Current rule: combine explicit wires and the breadboard's conductive nets;
detect when an Arduino Uno's own `5V` and `GND` connectors are joined by
a conductor. Errors are conservative and deterministic. **No** current limits,
diode conduction, bus voltages, firmware behavior, switches, current through
components, or simulators are modeled yet. A clean check does not certify a
safe, correct, or working circuit.

## Future hybrid artwork sources

We plan a versioned asset registry with entries including:
- canonical part and artwork variant;
- original repository and file path;
- immutable commit or content digest;
- source license and attribution;
- trustworthy connector mapping and units;
- whether this art is illustrative, schematic, or mechanically accurate;
- bundle/cache policy and offline availability.

Artwork fetched on demand must be sanitized as standalone SVG, not inserted
unsafely as remote HTML; exported diagrams must be self-contained.
