# Importing an existing KiCad board

**Open → choose a .kicad_pcb file** in Circuit Atlas, or import without a browser:

    node tools/import_board.mjs path/to/board.kicad_pcb --output board.json
    python3 tools/circuit_atlas.py validate board.json
    python3 tools/circuit_atlas.py render board.json -o board.svg

Try [the reproducible example](../examples/kicad-pcb-import-demo.kicad_pcb).

## Imported data

- Front-side footprints whose **exact library basename** matches an included or optional pinned KiCad footprint registry entry, including DIP/SOIC packages, several surface-mount resistor/capacitor packages, and selected pin headers. Twenty optional source entries load and verify on demand in the editor. The agent loads verified optional pad geometry with its local Python harness.
- Reference designators and values, saved in the document's sourceImport.parts array. References appear as component labels.
- Each pad's KiCad net identity. Nets with two or more pads become the minimal number of Circuit Atlas connections, using a deterministic minimum-length spanning tree. Each pad retains its physical ID; single-pad nets remain in sourceImport.nets.
- Pads, artwork and author/license data from the **Circuit Atlas registry**, not from the incoming PCB. Pad centers are reconstructed from board placement and rotation, then checked against the pinned registry pad positions. Unknown or altered layouts are refused.

The converted file uses the standard version-1 Circuit Atlas document format: parts, wires, pin geometry, provenance, and sourceImport. Save as JSON or self-contained editable SVG, then reopen it. The original third-party board file is not embedded in exports.

## Critical distinctions

**A KiCad printed-circuit-board net is a logical electrical connection, not a drawn wire path.** Circuit Atlas renders net relationships as *illustrative* wires. It does not import copper segments, vias, multilayer routing, PCB clearances, copper pours, board edge cuts, drill holes, or schematic symbols. Never infer that the generated diagram reproduces actual copper layout or describes a safe circuit. A footprint is *not* an electrically characterized component: a DIP-8 package might contain a timer, amplifier, or something entirely different.

Only front-side footprints at multiples of 90 degrees are accepted. Mirrored back-side components, arbitrary angles, missing/duplicate pad numbers, unsupported footprints, and differing pad geometry cause an explicit **failed import**. No quietly omitted parts or fictitious replacement drawings. The first importer limits boards to 180 footprints and 2 MB of source text; larger boards need streaming and a larger verified registry.

KiCad footprint and board **data** may have their own licenses. The importer does not embed the incoming board art; registered artwork retains its pinned, separately attributed license in exported SVG. The source board designer remains responsible for sharing their design under applicable terms.

**Fritzing .fz/.fzz support now exists for a narrow, source-verified subset.** See [Fritzing import](fritzing-import.md): historical generic red LEDs, resistors, and one specific Arduino Uno R3 revision, including original wire segment graph traversal and electrically shared power/ground source connectors; breadboards, other Uno variants, and unverified parts still reject. Fritzing parts have independent connector/view identifiers requiring verified mappings to licensed registered artwork. Importing a wiring graph while silently substituting unrelated artwork would be misleading. See the [source licensing audit](source-audit.md). Fritzing support should begin with verifiable per-part mappings and a topology-preserving archive parser.

## Verification

    node tests/external_import.mjs

The test covers source-footprint matching, physical pin registration with a rotated part, exact net memberships, browser/command-line deterministic parity, Python SVG round-trip recovery, and rejection of unsupported or malformed imports. The browser regression opens the sample through the actual file input and saves a screenshot artifact. No physical-board testing or general KiCad compatibility is claimed.
