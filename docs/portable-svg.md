# Portable Circuit Atlas SVG

A Circuit Atlas export is a **self-contained editable vector drawing** and a **reopenable circuit document**. No external graphics, scripts, or network requests are needed to view it.

## Round trip

1. Construct a diagram in the editor.
2. Select **Export SVG**. The file contains vector art, routed wires, artwork attribution, and the original circuit JSON.
3. Open that SVG file with **Open** in Circuit Atlas. It reconstructs components and wires from embedded metadata rather than guessing electrical connectivity from crossing lines.
4. The Python harness can exchange the same format:

~~~sh
python3 tools/circuit_atlas.py render examples/led-circuit.json -o /tmp/led.svg
python3 tools/circuit_atlas.py extract /tmp/led.svg -o /tmp/led.json
python3 tools/circuit_atlas.py validate /tmp/led.svg
python3 tools/circuit_atlas.py netlist /tmp/led.svg
python3 tools/circuit_atlas.py analyze /tmp/led.svg
~~~

All harness commands accepting a circuit document now accept either JSON or a Circuit Atlas SVG.

## Metadata contract

The SVG contains two separate metadata elements:

- **circuit-atlas-provenance:** original source attribution and per-asset licensing, retained from earlier exports.
- **circuit-atlas-document:** JSON with format = circuit-atlas/diagram+json, envelopeVersion = 2, registrySchemaVersion = 1, connectorGeometry, componentContracts, and diagram.

The connectorGeometry mapping contains each used type's exact [pinId, x, y] triples. Both importers reject an SVG if the installed registry would place a connector differently. They also validate diagram structure. This prevents silently relocating wires after a registry update.

**Version 2 adds a semantic registry lockfile.** The componentContracts mapping records, for each *used* type, its physical size, pin signal names and electrical roles, conductive buses, power-pin declarations, and full source-artwork provenance including the declared license and revision. Browser and Python importers independently verify these against the installed registry. A newly edited library entry cannot silently change how an older SVG circuit is electrically interpreted or which upstream artwork it claims. The check is structural and key-order-independent. Existing version 1 exports still open using the older geometry-only guard, but do **not** receive the new semantic protection retroactively.

This is a **compatibility check, not a cryptographic signature**, and does not prohibit visual vector edits in external editors. It locks the registry interpretation used when a Circuit Atlas document is reopened, not external changes to SVG appearance.

The diagram's optional `connections[].waypoints` contains up to twelve ordered absolute vector coordinates (`{"x":720,"y":570}`), used as mandatory visual routing stops by both renderers. They remain editable after SVG import, but do not change electrical connectivity. A waypoint inside a component clearance region yields a conspicuous dashed, blocked wire rather than being ignored. The browser supports dragging gold bend handles and editing coordinates in the wire inspector.

The embedded document represents the **electrical circuit**. The SVG can also be edited in Inkscape, Illustrator or another vector tool, but **manual edits to vector paths do not change embedded connections**. Reopening the file in Circuit Atlas regenerates the artwork from embedded JSON and the locally installed registry. For cross-editor circuit modifications, extract the JSON, edit it, and rerender.

Legacy vector-only SVG exports remain valid drawings, but cannot automatically recover circuit data. Use an earlier JSON backup for those.

## Security and limitations

- Imports parse XML only to find metadata; uploaded SVG elements are **never attached to the live browser document**. Circuit Atlas renders only the structurally validated circuit using its local registry.
- Document type and entity declarations are refused. Input size is capped at 10 MB.
- External image references, active scripts, arbitrary vector art and styles in uploaded SVGs are ignored.
- The version 2 semantic contract verifies pin meanings, conductive nets, dimensions, and declared provenance, but is not a cryptographic digest of every artwork path. It does not authenticate a maliciously altered document or assert that a source license is legally valid.
- No exported SVG can infer meaningful changes to electronic connections from external vector line edits. The embedded JSON is authoritative.
- Circuit warnings remain conservative checks, not electrical safety certification.

The browser-to-Python and Python-to-browser tests in tests/browser_smoke.mjs verify round trips across both implementations. Python tests additionally reject corrupt metadata, mismatched pin coordinates and non-Circuit-Atlas SVGs.


## Official Arduino populated-board illustrations and ShareAlike

When a diagram includes `uno-r3-populated`, the standalone SVG includes
202 independent, editable vector elements from
[Arduino's official UNO Rev3 documentation](../sources/arduino/README.md).
No image file, remote resource, stylesheet or special font is required to
render the exported board. A separate layer of 32 original, CC0-licensed
pin labels is generated from the independent KiCad signal mapping so users
can read the sockets without needing the inspector. These are functional
annotations, not a representation of Arduino's factory silkscreen.
Per-asset SVG provenance retains the original
revision, creator credit, and **Creative Commons Attribution-ShareAlike 4.0**
license. Redistributors must comply with that license's attribution and
ShareAlike obligations for the licensed material. Original Circuit Atlas CC0
drawings remain independently licensed.

The 32 main shield contact positions were independently compared with
KiCad footprint geometry; twelve auxiliary positions retain historical
coordinates and are not independently certified. The board is a visual
illustration, not a fabrication-ready mechanical drawing.

The previous Fritzing-derived art was removed because its permission for
reuse in other applications was disputed. Historical project revisions
preserve those source records, but new exports use Arduino's official art.

### Official Arduino Nano SVG

The `nano-populated` component carries 95 native paths from Arduino's CC BY-SA 4.0 Nano documentation asset and 30 separately CC0-licensed signal labels. Its source revision, pinout mapping and geometry provenance travel in both the SVG asset metadata and the version 2 semantic manifest. This is an editable self-contained vector, not an external `<image>` reference. Contact centers are independently aligned to the pinned KiCad Nano footprint.
