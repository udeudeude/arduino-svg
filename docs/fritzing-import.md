# Importing Fritzing sketches (.fz and .fzz)

Circuit Atlas Open now accepts Fritzing XML sketches (.fz) and bounded Fritzing ZIP bundles (.fzz). The agent interface is:

    node tools/import_fritzing.mjs sketch.fz --output circuit.json
    node tools/import_fritzing.mjs sketch.fzz --output circuit.json
    python3 tools/circuit_atlas.py validate circuit.json
    python3 tools/circuit_atlas.py render circuit.json -o circuit.svg

A [minimal sketch](../examples/fritzing-import-demo.fz) exercises LEDs, a resistor and a wire segment. A second [source-verified Uno R3 sketch](../examples/fritzing-uno-leds.fz) connects two resistor-limited LEDs to digital pins D3 and D5, with both cathodes returned to separate physical ground headers on the same board. A third [pushbutton sketch](../examples/fritzing-buttons.fz) uses a four-leg switch on D2 and a two-leg switch on D4, both configured for Arduino's internal pull-up. A fourth [Nano Rev3 sketch](../examples/fritzing-nano-leds.fz) connects two resistor-limited LEDs to D3 and D5 using opposite physical GND header positions.

## Exact supported scope

**Seven specific historical Fritzing core module IDs have verified connector semantics:**

| Fritzing module | Original connector identities | Circuit Atlas rendering |
| --- | --- | --- |
| 5mmColorLEDModuleID | connector0 cathode to K; connector1 anode to A | Atlas-authored generic LED vector |
| ResistorModuleID | connector0 to 1; connector1 to 2 | Atlas-authored resistor vector |
| arduino_Uno_Rev3(fix) | 30 verified source connectors: D0–D13, A0–A5, 5V and GND, including duplicate header contacts | Licensed, populated Atlas Uno R3 vector (not Fritzing board artwork) |
| Arduino Nano3(fix) | 30 external header identities: D0–D13, A0–A7, power, reference, reset and VIN; physical header contacts 4/29 share GND and 3/28 share RESET | Independently licensed Arduino populated Nano Rev3 vector, pads addressed by physical numbers 1–30 |
| HalfBreadboardModuleID | 420 physical sockets: A–J rows at 98,99,1–30 and W/X/Y/Z rails at 1–29 excluding 6/12/18/24; 64 five-contact strips and four independent 25-contact rails | Independently authored, source-aligned Circuit Atlas vector; NOT the 10-column Atlas mini-breadboard |
| 20A9BBEE34_ST | Four physical legs: connector0/1 internally common, connector2/3 internally common; normally-open momentary contact between the two buses | Atlas two-terminal logical pushbutton, **not** a four-leg physical illustration |
| f75fce820d6290130b78084babcfe946 | Two independent terminals connector0 and connector1 | Atlas two-terminal logical pushbutton, **not** the source's mechanical illustration |

The mappings were checked against Fritzing's original part definitions: [LED-generic-5mm.fzp at pinned commit](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/obsolete/LED-generic-5mm.fzp) [resistor.fzp](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/resistor.fzp), and [arduino_Uno_Rev3(fix).fzp](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/arduino_Uno_Rev3%28fix%29.fzp) at the same pinned revision. The Nano mapping was checked against pinned [Arduino Nano3(fix).fzp](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/Arduino%20Nano3%28fix%29.fzp), where Fritzing source connectors 16–45 describe 30 external contacts, not Arduino digital pin numbers. Hidden ICSP connectors 55–60 are **not** mapped. The switch definitions were checked against pinned [four-leg pushbutton](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/pushbutton_4_horizontal.fzp) and [two-leg pushbutton](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/Round%20Pushbutton.fzp) metadata. The latter's source file calls it a "Square Pushbutton"; the original module ID, not a colloquial shape name, controls the mapping. Internal contact buses are normalized to a pair of Atlas electrical pins; `sourceImport.parts[].sourceConnectorToAtlasPin` records precisely which physical legs were collapsed, and the per-part representation note warns that artwork and mounting geometry differ. Normally-closed, non-SPST and currently pressed instance overrides are rejected. Selecting an imported switch in the editor's Inspector displays the same fidelity warning to a person, not only to the agent in JSON.

Only red LED instances can currently use Atlas's red illustration; any explicit non-red color is rejected. The Inspector shows recorded instance properties such as resistance and color. The original LED module is now obsolete; **similar-looking but differently identified modules are not silently substituted**. Neither these original SVG artworks nor bundled custom SVGs are copied into Circuit Atlas.

The Nano part has two physically different GND pads (4 and 29) and two RESET pads (3 and 28), each pair joined internally in the Nano registry and in Fritzing. Both physical pad identities are preserved in source net membership, and the generated drawing uses the existing internal copper connection without inventing an external wire between them. The official Uno part's ground and 5V buses expose several separate physical connector IDs. Circuit Atlas intentionally maps them to one **electrical** GND and 5V pin apiece, merging source-connected aliases and avoiding false independent nets. Source connector identities are not individual editable pad shapes; this represents board-level electrical connectivity, not physical jumper locations. Unsupported Uno contacts, including VIN, 3V3, RESET and ICSP, still fail closed when connected. Other Uno revisions are not assumed equivalent.

Fritzing WireModuleID segments are logically traversed to reconstruct connections between recognized component terminals, including chains and branches. Multi-terminal Fritzing nets are laid out as deterministic, short, source-pin-aware spanning trees instead of redundant wires all returning to the lowest-ID part. The original complete net memberships remain in sourceImport.nets. Diagram wiring remains a *topological representation*; source wire bends, original colors, exact breadboard placement, rotations, physical pins and electrical component properties are **not** guaranteed to be preserved. Titles and instance properties survive in sourceImport.parts; original model indices are reflected in stable component IDs. The result is an editable Atlas JSON or self-contained SVG with licensed Atlas-owned artwork.

An unknown part, connector, target, transformation, malformed XML, unconnected floating wire or ambiguous ZIP bundle causes the **entire import to fail** with an error. This importer still rejects many ordinary Fritzing designs containing a different Arduino revision, an unsupported Nano variant, other breadboard sizes, other switch variants, custom part or unmodeled Uno connector. It does not represent general Fritzing compatibility. The next major improvement needs verified breadboard contact-net mapping, more Arduino variants and more reliable spatial layout.

## ZIP handling and safety

A .fzz is a ZIP archive containing one .fz sketch and sometimes additional .fzp, .svg and program files. Only the sketch is read; **no bundled part, external path, image, program, or embedded artwork is executed or reused**. The parser enforces size, count, filename, decompressed-length and checksum limits, and refuses encrypted/unsupported/malformed archives. Supported entries are stored or raw-DEFLATE ZIP members. In the editor, .fzz decoding uses the browser's raw-DEFLATE capability; on browsers without this capability, extract the .fz file locally and open that instead. The Node importer uses built-in ZIP/DEFLATE facilities without dependencies.

Fritzing's [sketch format documentation](https://github.com/fritzing/fritzing-app/wiki/2.2-Sketch-file-format) describes moduleIdRef, modelIndex, wire instances, and per-view connectors. Some Fritzing views can have different wire routing; this importer selects **breadboardView** exclusively and refuses missing views. It does not claim parity with Fritzing rendering or verification against a physical circuit.

## Regression tests

    node tests/fritzing_import.mjs

Checks include Nano physical header numbering and its internal GND/RESET buses, Arduino-code pin parity, strict rejection of hidden ICSP connectors, Uno source pin numbering (all D0–D13), duplicated power/ground header electrical buses, four-leg pushbutton internal contact buses, two-leg switch mapping, generated Arduino INPUT_PULLUP code for imported switches, polarity mapping, resistor terminal identity, graph traversal across a wire instance, command-line parity, ZIP checksum validation, malformed-file rejection, Python SVG round-trip recovery, and browser Open/re-export behavior. Test fixtures are independently authored XML using the published core module IDs, not copied Fritzing artwork.

## Verified historical half breadboard

The [pinned Fritzing halfBreadboard.fzp](https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0/core/halfBreadboard.fzp) declares exactly **420** physical socket identities partitioned into **68 disjoint internal buses**. Two source IDs, 98 and 99, precede columns 1–30 in each of the ten A–J rows; the rail labels W, X, Y and Z each contain 25 physical sockets. Each A–E row-strip is separate from its F–J counterpart across the insulating trench. The four long rails are mutually independent, and coloring does NOT imply any connection to power or ground. The importer retains source hole identities, joins internal metal without inventing exposed jumper wires, and refuses unverified size changes. [The reproducible half-board sketch](../examples/fritzing-half-breadboard.fz) connects an Uno D3 output through an internal five-socket bus to a resistor and LED and returns via one long rail to ground. The 420 native socket marks are editable SVG vectors authored by Circuit Atlas under CC0; no Fritzing drawing is copied.

**Inspecting a breadboard contact:** In the editor, select the half breadboard, search for a socket such as `A1`, `F1`, `W1` or `X1` in the Inspector, then choose **Show internally connected contacts**. A tap on a socket in normal selection mode also probes it; wire mode still connects the chosen pin. Teal outlines show contacts joined by *internal metal within that one board*, while amber outlines mark pins on *other components* reached through actual wires. The Inspector lists all sockets in the selected strip and the number of externally connected pins; it never assumes a red or blue rail has voltage. This is an inspection overlay only, not a changed wire, part position or exported SVG object. The inspector works for all registered components with internal buses, including the Nano's duplicated GND and RESET header contacts. External connection summaries are derived from the complete circuit netlist rather than visual proximity.

For agents, query the same model without opening a browser:

    node tools/inspect_bus.mjs circuit.json fz-20 W1

The output includes `internalPins`, `netId`, `externalPins` and `connectedWires` and is consistent with `window.CircuitAtlas.inspectBus(componentId, pinId)`. Exact source component insertion and jumper geometry are NOT imported; additional breadboard variants are still refused.
