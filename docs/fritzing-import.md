# Importing Fritzing sketches (.fz and .fzz)

Circuit Atlas Open now accepts Fritzing XML sketches (.fz) and bounded Fritzing ZIP bundles (.fzz). The agent interface is:

    node tools/import_fritzing.mjs sketch.fz --output circuit.json
    node tools/import_fritzing.mjs sketch.fzz --output circuit.json
    python3 tools/circuit_atlas.py validate circuit.json
    python3 tools/circuit_atlas.py render circuit.json -o circuit.svg

A [minimal, reproducible sketch](../examples/fritzing-import-demo.fz) exercises three independently recognized parts, a direct connection, and a connection passing through a Fritzing wire instance.

## Exact supported scope

**Only two historical Fritzing core module IDs currently have verified connector semantics:**

| Fritzing module | Original connector identities | Circuit Atlas rendering |
| --- | --- | --- |
| 5mmColorLEDModuleID | connector0 cathode to K; connector1 anode to A | Atlas-authored generic LED vector |
| ResistorModuleID | connector0 to 1; connector1 to 2 | Atlas-authored resistor vector |

The mappings were checked against Fritzing's original part definitions: [LED-generic-5mm.fzp at pinned commit](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/obsolete/LED-generic-5mm.fzp) and [resistor.fzp](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/resistor.fzp). Only red LED instances can currently use Atlas's red illustration; any explicit non-red color is rejected. The Inspector shows recorded instance properties such as resistance and color. The original LED module is now obsolete; **similar-looking but differently identified modules are not silently substituted**. Neither these original SVG artworks nor bundled custom SVGs are copied into Circuit Atlas.

Fritzing WireModuleID segments are logically traversed to reconstruct connections between recognized component terminals, including chains and branches. Diagram wiring is a deterministic *topological representation*; source wire bends, original colors, exact breadboard placement, rotations, physical pins and electrical component properties are **not** guaranteed to be preserved. Titles and instance properties survive in sourceImport.parts; original model indices are reflected in stable component IDs. The result is an editable Atlas JSON or self-contained SVG with licensed Atlas-owned artwork.

An unknown part, connector, target, transformation, malformed XML, unconnected floating wire or ambiguous ZIP bundle causes the **entire import to fail** with an error. This conservative first iteration intentionally rejects typical Fritzing designs containing an Arduino, breadboard, button, or custom part. It does not represent general Fritzing compatibility. The next major improvement needs source-verified Uno/Nano and breadboard connector mappings and physically sensible layout rules.

## ZIP handling and safety

A .fzz is a ZIP archive containing one .fz sketch and sometimes additional .fzp, .svg and program files. Only the sketch is read; **no bundled part, external path, image, program, or embedded artwork is executed or reused**. The parser enforces size, count, filename, decompressed-length and checksum limits, and refuses encrypted/unsupported/malformed archives. Supported entries are stored or raw-DEFLATE ZIP members. In the editor, .fzz decoding uses the browser's raw-DEFLATE capability; on browsers without this capability, extract the .fz file locally and open that instead. The Node importer uses built-in ZIP/DEFLATE facilities without dependencies.

Fritzing's [sketch format documentation](https://github.com/fritzing/fritzing-app/wiki/2.2-Sketch-file-format) describes moduleIdRef, modelIndex, wire instances, and per-view connectors. Some Fritzing views can have different wire routing; this importer selects **breadboardView** exclusively and refuses missing views. It does not claim parity with Fritzing rendering or verification against a physical circuit.

## Regression tests

    node tests/fritzing_import.mjs

Checks include polarity mapping, resistor terminal identity, graph traversal across a wire instance, command-line parity, ZIP checksum validation, malformed-file rejection, Python SVG round-trip recovery, and browser Open/re-export behavior. Test fixtures are independently authored XML using the published core module IDs, not copied Fritzing artwork.
