# Circuit Atlas

**Circuit Atlas** is an editable SVG-native electronics diagram editor with a machine-readable component registry and a command-line agent harness.

**Web app:** https://udeudeude.github.io/arduino-svg/

## One-tap, large editable projects from an agent

ChatGPT or another agent can now deliver a **large, arbitrary registered-contact project** to the phone editor without Compose or downloading and selecting a file manually. After validating and reviewing a portable `.project.json`, run `node tools/deliver.mjs path/to/project.project.json`, inspect its contents for private material, and **publish the generated immutable `deliveries/<SHA-256>.project.json` file to this public repository**. The resulting `?delivery=<SHA-256>` link loads the exact archive, verifies every byte and all included pin/net contracts, and asks before replacing an existing draft (which is restorable). Published archives are public, not live-synchronized or electrically certified. [Full workflow and privacy/verification limits](docs/HOSTED-DELIVERY.md).

## HackerBox 0066: Heltec V2 source pinout

An initial [HackerBox 0066 project](examples/hackerbox-0066-heltec-v2.json) contains the **editable, source-dimensioned Heltec WiFi LoRa 32 V2-family board** with 36 individually registered header contacts, 50.2 × 25.5 mm outline and 2.54 mm header pitch. It uses original Circuit Atlas artwork, not copied manufacturer imagery. The agent can generate a one-tap phone editor link via `node tools/share.mjs examples/hackerbox-0066-heltec-v2.json`, or open the project as JSON from the app. [Read the source-evidence and limitations](docs/HACKERBOX-0066.md). This is a verified *header reference*, **not** a claim that the physical kit revision or external circuitry has been identified; internal component positions and header edge offsets are illustrative/assumed.

## Physical, Schematic and Assembly

The editor now has **three distinct representations of one saved electrical circuit**:

1. **Physical** shows the unchanged, editable source vector hardware and original registered pin coordinates. Board and prototyping models are physically calibrated where stated in their component provenance; small generic devices still have illustrative dimensions.
2. **Schematic** shows conventional electrical symbols, **only** when the exact Uno/Nano-to-resistor/LED/button topology can be verified from connected nets. Source-pitch-calibrated breadboard conductive strips are recognized. Unlike a picture of the populated board, symbol sizes do not claim to be physical dimensions. Unrecognized wiring is explicitly refused and exact recorded terminal connections are shown instead. The phone gets a separately reflowed schematic, not an illegible scaled desktop page.
3. **Assembly** reviews **registered electrical endpoints**, one saved wire at a time. Select either endpoint to magnify that same physical connector in the original vector. This is **not** a verified jumper-hole plan or safe chronological build instruction; lengths, actual lead insertion, and assembly order still require separate evidence.

On phones, tap **Views** in the header to open Schematic and access the three-view selector. In Physical the selector is hidden to preserve the entire source-backed Uno within the fitted iPhone workspace. Switching views does not alter the project, diagram coordinates, Undo history, source SVG export, or stored electrical connections. The programmatic agent/browser harness exposes `getSchematic()`, `getAssemblyReview()`, `setViewMode(mode)` and `getViewMode()` on `window.CircuitAtlas`.

## What opens on your first visit

On a browser with no saved Circuit Atlas draft, the editor now opens an
editable **official Arduino Uno Rev3** with a red LED on D3 through an
automatically calculated series resistor, and a ground-connected button on D2.
This is a *demonstration circuit*, not a claim that these parts are physically
assembled. The actual populated board artwork, USB connector, header positions,
electrical pin mapping and calculated design assumptions come from the existing
verified registry and deterministic Compose compiler. **New** starts empty;
**Compose** replaces the demonstration with a supported described circuit.

A saved diagram always takes precedence, including a deliberately empty one.
The starter is not written to browser storage until the diagram is edited.
Previously saved diagrams with the deprecated rectangular Uno remain intact
and continue to offer the explicit, undoable **Use official Uno** migration.

**Historic Fritzing Uno imports:** An older imported sketch may still show the
incorrect rectangular Uno, but its former importer collapsed physically distinct
power/ground header sockets into one logical connector. In those documents the
**Reimport original .fz** action replaces the disabled generic upgrade. Select
your actual original .fz or .fzz file. Circuit Atlas compares recorded part
identities, source positions, source wire records and logical electrical nets
before offering to rebuild the editable circuit using the genuine populated
Uno and the physical socket identities **from the supplied file**. Because
historic saved data discarded certain physical socket identities, these checks
**cannot authenticate the original source** or rule out a different file that
uses electrically equivalent ground sockets; read the confirmation carefully. Confirm to replace the diagram; **Undo**
recovers the prior saved version. A different sketch is rejected, and there is
no trustworthy way to infer the original exact socket from an old diagram
without its source. The reimport does not preserve later Atlas-only edits or
turn electrical line routes into physical jumper placement instructions.


## Connect exact electrical contacts on a phone

Tap **Wire**. On narrow screens Circuit Atlas opens **Inspector → Wire two physical contacts** rather than expecting a finger to strike a tiny Arduino header hole at whole-circuit Fit. For each end, choose the actual part, search the documented pad/signal (for example `D3`, `GND`, or `connector64`), and select the **exact registered contact**. The original physical vector highlights each choice; **Connect contacts** creates one editable electrical connection with Undo. The action remains reachable above the scrollable selectors. Existing per-component **Use selected pin** can also start a wire and carries its chosen endpoint into the form. Saved diagrams, component positions and physical pin identifiers remain unchanged until Connect.

This is **electrical connectivity only**, not a verified jumper placement, breadboard-hole insertion plan or assurance that the resulting circuit is safe. Check electrical diagnostics, actual ratings and connector geometry before assembly. Agents can likewise call `CircuitAtlas.connectPins({component:'board',pin:'connector64'},{component:'r1',pin:'1'})` against the loaded registry; malformed contacts and duplicate connections are rejected. Use `CircuitAtlas.getDocument()` and `CircuitAtlas.validate(...)` to inspect the result. The editor does not invent paths between physical sockets.

## Move small parts on an iPhone

Use **Find part** beside the canvas zoom controls to select any board, light-emitting diode, resistor or button by name. On an iPhone it opens the full-height canvas and zooms to the *original editable vector* at a legible scale, without changing physical dimensions or circuit connections. Use **Fit** to see the full drawing again, or **Details** to return to the Inspector. Alternatively, select a part from **Inspector → Choose a component**. When a small part is selected, a 44-pixel **MOVE** grab target appears beside it on the canvas: drag that target with one finger to move the real part without having to hit its tiny vector strokes. The handle scales with zoom and disappears for large components and in Wire mode; it is never exported. **Rotate** stays visible on the canvas, while **Zoom to this part** in the Inspector magnifies real pad geometry. Use **Fit** to return to the whole diagram.

**Readable electrical map on phones:** Open **Find part** to see a touch-sized D-pin → resistor → LED → ground or D-pin → button → ground map when the current *connected electrical graph* passes the Arduino Sketch topology check. Tap a component in the map to magnify its registered art. For unsupported circuits, Find part continues to list individual editable components without inventing a schematic. The map describes electrical connectivity, **not** physical jumper placement. On narrow displays, connection traces remain 2 screen pixels thick at fitted zoom; this editor-only treatment does not change saved SVG stroke sizes or actual connector geometry.

**Trace on an iPhone:** In the full-height canvas, **Trace** visits actual registered contacts at 250% magnification. For recognized, electrically checked Arduino circuits it follows the verified signal → component → return sequence. For incomplete or imported circuits that fail the narrow sketch check, it visits **both literal terminals of every saved direct wire**, with a persistent two-ended guide, rather than inventing a circuit or leaving the Trace action unavailable. **Fit** returns to the complete overview. Trace is inspection only: it does not certify behavior, physical jumpers, or a particular breadboard hole; saved connections and SVG export are untouched.

**Inspect exact terminal connections:** In the split **Inspector**, expand **Exact connected terminals** below the D-pin → component → ground path. Each row is a literal connection from the editable diagram, showing both registered endpoints (for example, **Uno · D3 ↔ R1 · 2**, then **R1 · 1 ↔ LED 1 · A**). Tap either 44-pixel-high contact button for a 250% close-up and an orange ring on that *specific original terminal*, not merely its component. **Pins** returns to the Inspector with the list still expanded, and **Fit** restores the overview. The terminal list never invents jumper paths, breadboard holes, component orientation or switch continuity; the actual board and exported vector remain unchanged.

## Compose a circuit from a description

Choose **Compose** in the browser, where Create and Cancel stay at the top of the
scrollable dialog on narrow phones. Enter, for example, `Arduino Nano with three
LEDs on D3, D5 and D6, and a button on D2`. A named board alone, such as
`Arduino Uno Rev3` or even the user's `Arquino uno r3`, creates an **unwired,
editable official-board diagram**, rather than silently adding components.
The **Example** button also generates a sourced, populated Uno Rev3 diagram.
Older documents using the deprecated conceptual `uno` icon remain readable
without silently rewriting their electrical contacts. If you open one, a prominent
**Use official Uno** command appears above the canvas, including
on an iPhone. This explicit, Undo-able operation replaces the incorrect board
silhouette/USB position with the existing licensed Arduino vector, maps **all
22** legacy pin identifiers to verified official Rev3 connectors, and moves
nearby symbols away from the larger board. Your wires keep their electrical
endpoints and are rerouted using the current diagram geometry. Source-imported
boards, overlaps and manually bent wires require manual resolution rather than
a misleading automatic conversion. In complex designs, use **Arrange** and
inspect the wire paths after migrating; board graphics cannot guarantee physical
assembly correctness.

For an agent or scripted conversion, write a **new file** rather than changing
the original:

```sh
node tools/upgrade-legacy-uno.mjs old-circuit.json --output converted-circuit.json
python tools/circuit_atlas.py validate converted-circuit.json
```

The same deterministic, offline compiler is available to agents:

```sh
node tools/compose.mjs 'Arduino Uno with two LEDs on D3 and D5 and a button on D2'
node tools/compose.mjs 'Arduino Nano with three LEDs on D3, D5 and D6' --led-current-ma 4 --output /tmp/composed.json
python3 tools/circuit_atlas.py validate /tmp/composed.json
python3 tools/circuit_atlas.py render /tmp/composed.json -o /tmp/composed.svg
```

The default command prints a machine-readable result with explicit pin assignments, assumptions
and a versioned editable diagram. `--output` writes plain diagram JSON for the editor's
**Open** command or for rendering into self-contained SVG. Unlike a general-purpose language
model, this is a **deliberately restricted** compiler: source-verified Arduino Uno
Rev3 and classic Nano boards, zero or 1–8 LEDs, zero or 1–8 buttons, optional
D2–D13 pin choices, series-resistor topologies and pull-up button
wiring. It rejects servos, sensors, motors, conflicting pins, unsupported boards and requests
to omit LED resistors instead of fabricating a circuit. The composer now calculates an E12 series resistor from a **user-settable 1–10 mA current ceiling** and explicit engineering assumptions: a 4.75–5.25 V planning supply and 1.8–2.2 V generic red LED forward-voltage interval. For the default 5 mA ceiling it selects **820 Ω**, predicting an ideal-source upper bound of 4.43 mA per LED and a per-resistor peak of 15.28 mW (including ±5% resistor tolerance). These are not measured parts or validated supply specifications. The full structured assumptions, upper-bound per-pin current, total all-on current, and resistor power estimate are retained in the generated diagram and reusable SVG; subsequent graphical edits discard the stale calculation snapshot.
Button inputs require `INPUT_PULLUP` in Arduino code. Loads are placed on the side of the board containing their selected pins, and ground connections share one explicit electrical return rather than overlapping several full-length ground wires. Generated diagrams require hardware
and software validation before construction. The model intentionally ignores the board's own consumption and other loads; the pin recommendation of 20 mA comes from [Arduino Uno Rev3](https://store.arduino.cc/products/arduino-uno-rev3/) and [classic Nano](https://store.arduino.cc/products/arduino-nano) specifications. The 10 mA model ceiling is deliberately stricter than that recommendation. Board-wide electrical safety is not certified.

## Generate Arduino code from actual circuit wiring

Choose **Sketch** to generate an editable demonstration `.ino` file from the **current
electrical connections**, then modify it and choose **Check wiring ↔ code** before
saving. The tool does not trust visible labels, composer calculations, or visual
coordinates to assign pins. On a Nano, for example, physical pad 6 is mapped
to the actual **digital D3** signal, not Arduino digital pin 6.

Supported topology is intentionally narrow: one classic Arduino Uno or Nano;
red LEDs, each with a *separate series resistor* driven from D2–D13 and
returning to ground; and momentary pushbuttons connected between individual
digital inputs and ground, using `INPUT_PULLUP`. Passive breadboard nets are
followed. Bare LEDs, ambiguous wiring, shared resistors, unused connected pins,
and unsupported components are refused. Demo behavior pairs buttons with
LEDs by digital pin order, blinks unpaired LEDs, and reports unpaired buttons
to the serial monitor. **This is demonstration behavior, not functionality
inferred from a natural-language request.**

Both editor and command line share the same topology checker:

```sh
node tools/compose.mjs 'Arduino Nano with 2 LEDs on D3 and D5 and a button on D2' --output /tmp/circuit.json
node tools/sketch.mjs /tmp/circuit.json --output /tmp/CircuitAtlasDemo.ino
node tools/sketch.mjs /tmp/circuit.json --check /tmp/CircuitAtlasDemo.ino
```

The checker resolves literal pin numbers, simple constants, `pinMode`,
`digitalRead`, and `digitalWrite`, comparing configured directions to wiring.
Dynamic pin expressions are explicitly reported as unverified. This is **not**
a C++ compiler, general source analyzer, board programmer, simulator, or
electrical safety certification. Inspect the result and verify actual hardware
and ratings before uploading. The editable circuit SVG remains the source
of truth for connectivity.
## Arrange an existing circuit

Click **Arrange** to reorganize the current circuit without disconnecting a
single pin. For scripted workflows, run `node tools/arrange.mjs diagram.json --output arranged.json`;
omit `--output` for a machine-readable report including before/after metrics and
an importable diagram. The deterministic graph-aware layout uses actual rotated
footprints, connector positions and label clearance; it holds the primary
Arduino/breadboard anchor still while moving connected components toward
shorter, cleaner wire runs. It penalizes likely straight-line crossings,
wire paths through component outlines and unused diagram area, then checks the
real obstacle-aware router before applying a change. A layout that introduces
more blocked routes is rejected. The full operation is **Undo**-able, and
SVG/JSON exports retain the new positions and unmodified electrical graph.

For diagrams with custom manually placed wire bends, Arrange refuses to act
rather than silently relocating or ignoring the authored bend points.
The optimizer currently supports up to 30 components and 90 connections;
its objective is a transparent heuristic rather than a claim of globally
optimal artwork. The status message reports actual post-routing crossing
counts and wire lengths, which may not each improve in every case.

## Publication-quality vector plate

Use **Plate SVG** for a composed, source-attributed technical sheet: a restrained
typographic title, accurate component and connection counts, registration rules,
a visible author/license credit block, and an explicit assembly-safety reminder.
Every component path, pin position, wire and annotation stays independently
editable vector geometry. Full original source URLs, revisions and circuit
semantics remain in the SVG metadata; **Open** in Circuit Atlas or the Python
agent's `extract` command recovers precisely the same diagram as the compact
**Export SVG** format. The publication layer does not purport to be a PCB
manufacturing drawing. If a source does not declare its license, the plate
prints **License not recorded**, never an invented permission grant.

This is a visual layout improvement, not new manufacturer artwork. For accurate
populated hardware appearance, use the licensed official Arduino Uno or Nano
illustrations; KiCad land patterns remain explicitly footprints rather than
photographic board representations.

## What works

- Search a growing library of **twenty** components: seven original illustrations (Arduino Uno, conceptual breadboard, LED, resistor, pushbutton, potentiometer, buzzer), eleven pinned, scale-accurate **KiCad-derived connector and PCB footprints**, and two official Arduino documentation-derived populated-board illustrations (Uno R3 and Nano) under CC BY-SA 4.0 (DIP-8/14/16, SOIC-8/14/16, TO-220-3, and 0805 resistor and capacitor land patterns).
- New components find open positions using actual registered dimensions, avoiding the old pile-up of overlapping boards. Drag one near another to align its edges or centers with temporary teal guides; hold **Alt** while dragging to disable snapping. Arrow keys nudge a selected part by 1 vector unit, or 10 units with **Shift**. Alignment helpers are editor-only and excluded from exported artwork.
- Place, drag, **rotate by 90°**, label, and delete components; click their gold connector pads to draw wires. Use **R** or **Rotate ↻**. Rotating keeps each part centered, the original electrical pin identities attached, and portable SVG and JSON fully editable in the browser and Python harness. **Alternatively, select a component and use the Inspector pin chooser** to start a wire, then select the destination component and its pin. On boards with many contacts, **Find a pin** filters by physical pad number, signal alias (D13/SCK and ~RESET), or role. It highlights the matching pad in both artwork and canvas without changing electrical pin identity. This is particularly useful on phones at reduced zoom.
- Mobile: use **Focus** on the drawing's zoom rail to devote the entire phone workspace to the circuit. **Details** returns to the Inspector and Electrical checks with your previously chosen split intact. The toggle does not change the circuit or its export, and mobile canvas buttons have larger finger targets. Select any part and use **Zoom to this part** in its Inspector to center and magnify its true vector drawing, automatically entering Focus on a phone; **Details** restores the pin picker. At fitted zoom, the Inspector's searchable pin picker is still preferable to trying to tap dense hardware pads. This has mobile Chromium regression coverage, not physical iPhone Safari certification.
- **Moving small parts on an iPhone:** at Fit zoom, use **Inspector → Choose a component** to select a resistor, LED, switch or board by name instead of trying to hit its tiny illustration. The selected component gets **Rotate ↻** beside the Inspector tabs and **Rotate 90°** plus four **Move 10 units** touch-sized arrows in the Inspector. **Zoom to this part** centers and magnifies the selected part for direct dragging; **Details** returns to the controls. Near-miss touches within 22 screen pixels of compact parts also select and drag them (unless **Wire** is active). These operations preserve connector identities and are undoable. At crowded crossings, use the component picker to avoid selecting the wrong object.\n- Mobile: open the **Parts** drawer to choose components, then dismiss it with **Escape** or by tapping outside. The editor supports **one-finger panning over empty canvas**, **two-finger pinch zoom**, and an adjustable horizontal divider between canvas and inspector. Drag the divider or focus it and press **Up/Down**; the chosen proportion is saved locally. **Inspector** and **Electrical checks** use separate full-width tabs rather than two cramped side-by-side phone columns. The compact mobile header keeps branding and the horizontally scrollable command toolbar on one row, giving more height back to the drawing. The **›** control reveals normally hidden commands, including **Export SVG**, and **‹** returns to the first controls; horizontal swipe still works.
- Select and delete wires, undo and redo changes, zoom and **fit the canvas to the actual circuit** (not a mostly empty fixed sheet).
- **Editable route waypoints**: select any wire to add, drag, numerically edit, or remove up to twelve ordered bend points. The obstacle-aware router visits every point, displaying a dashed blocked route if a requested point lies inside a component. Waypoints survive JSON and reversible SVG exports and match the Python agent harness. Try **Drag a custom wire bend** in the gallery; these are visual constraints, never electrical junctions.
- **Obstacle-aware Manhattan wiring, overlap-aware fan-outs, and insulated crossing bridges**: connectors escape part outlines, then wires choose short right-angle paths around spaced clearance boundaries. Later wires consider previous routes and prefer nearby alternative corridors instead of laying long segments on top of existing traces. The unavoidable short departure from a shared pin is not reported as a routing defect. Paths automatically recompute when components move. Overlapping arrangements that cannot be routed clearly are drawn in dashed red and flagged. Try **Try obstacle-aware routing** in the example gallery.
- Import existing **KiCad .kicad_pcb board files** from the Open control or agent command. Front-side pads must match registered, licensed KiCad artwork geometrically, so unverified parts or altered footprints fail closed. Logical net connectivity, references, values, and source provenance survive portable SVG; PCB copper tracks are *not* reconstructed. [Scope, example and limitations](docs/board-import.md). Limited Fritzing .fz/.fzz import also accepts source-verified historical red LED and resistor modules plus verified historical Uno R3 and Nano Rev3 modules, including Nano's 30 physically numbered headers, internally shared GND/RESET, and wire-segment topology traversal. Unsupported board pins and unknown modules are rejected. See [Fritzing importer scope](docs/fritzing-import.md).
- Import/export circuit JSON and **reopenable, self-contained SVG** with full vector artwork, source licensing, and embedded semantic connectivity. Version 2 exports include a per-component semantic lockfile: Python and browser imports refuse silently changed conductive buses, pin roles, mechanical sizes, or artwork provenance, while older geometry-only SVGs remain readable. See [portable SVG format](docs/portable-svg.md).
- Automatically save the draft locally in the browser.
- Load a sample circuit with **Example**, explore **insulated wire bridges**, or open the **mechanically scaled footprint gallery** from the left sidebar.
- Detect switch-activated bare-LED hazards, including switches on both sides of an LED, while respecting series resistors. Explore **Find an LED hazard requiring two switch presses** in the gallery or analyze `examples/switch-led-hazard.json` with the Python harness.
- Detect GND-to-5V, GND-to-3.3V and 3.3V-to-5V power-rail conflicts on and between supported Arduino boards, including connections through modeled breadboard buses. This uses verified board supply pins rather than misleading breadboard rail colors. Warn about a **bare LED wired directly across a board's 5V/GND rails without a series current-limiting resistor**, or connected backwards. See the **Diagnose an unsafe LED circuit** example; warnings also appear in the Python analyzer.
- Inspect the **populated Arduino Uno R3** in the gallery: 202 manufacturer-authored editable SVG primitives plus 32 legible, separately CC0-licensed pin-label overlays, 44 preserved connector IDs and eight internal buses. Connector spacing is mechanically scaled; the illustration itself is not a fabrication drawing. Its pinned revision, source attribution and CC BY-SA 4.0 license are embedded in SVG. The 32 main header positions match KiCad. See [reproducible importer](sources/arduino/README.md).
- Inspect the **Arduino Uno R3 and Nano mating footprints** in the dedicated board gallery. They reproduce the physical 2.54 mm connector pitch and pad positions from pinned KiCad Module source files and identify pads using a separately pinned KiCad symbol mapping, but they are **PCB mating templates**, not populated-board illustrations. Pad indices are source footprint pad numbers, not Arduino digital pin numbers; the inspector resolves them to source-verified names such as D13, +5V, and GND.\n- Try **See separated wire fan-out** in the gallery. Parallel runs are separated when possible, while actual wire intersections continue to use explicit insulated bridges. Routing is deterministic but depends on connection order, and heavily congested diagrams can still have documented visual overlaps.
- **Explore electrical connectivity in the browser:** select a numbered net in the Inspector's Connectivity section to highlight every electrically connected connector and wire. The view expands breadboard internal buses without confusing crossing wires with junctions; click the selected net again to clear highlighting. Isolated pins are counted separately. Search connected nets by component ID, label, pin number, role or signal name; **Show more** pages through circuits with more than 30 nets instead of hiding their remaining connections. Net highlights are editor-only and never contaminate exported SVGs. The **Export netlist** button downloads the same connected-net data available to the Python harness.
- Use the same registry definitions (geometry, pins and artwork) in the browser **and** Python agent harness.

> Most artwork is illustrative and is **not** a mechanical reference. Eleven KiCad footprint views have correctly scaled pad centers but are **PCB footprints**, not assembled product illustrations. Circuit analysis catches a narrow class of direct shorts, not general electrical safety.

## Try it locally

The app loads its registry and example with `fetch`, so run a local web server instead of opening the HTML file through `file://`.

```sh
python3 -m http.server 8000
# Open http://localhost:8000
```

No build process or external JavaScript dependencies are required.

## Share editable circuit links with ChatGPT

For a valid registry-backed diagram, run `node tools/share.mjs circuit.json` to produce a
**one-tap link** into the editor, independent of the limited Compose parser. The diagram
travels inside the URL fragment, not to a third-party server. In the browser **Link**
copies an editable URL for your current design. A saved local project is never silently
overwritten: importing a linked project offers a choice and retains a **Previous draft**
backup you can restore after a reload. The fragment is removed from the address bar
after opening. Link size is bounded; use SVG or JSON export for larger documents.
This enables delivery and later link-based revision, **not** live synchronization.
See [agent handoff format and acceptance tests](docs/agent-handoff.md).

## Agent harness

Both editor and harness read [registry/components.json](registry/components.json). A portable diagram consists of versioned JSON with component IDs, types, coordinates, and connections.

```sh
python3 tools/circuit_atlas.py catalog
python3 tools/circuit_atlas.py pins
python3 tools/circuit_atlas.py lookup D13 --part nano-populated
python3 tools/circuit_atlas.py lookup GND
python3 tools/circuit_atlas.py describe dip8
python3 tools/circuit_atlas.py netlist examples/led-circuit.json
python3 tools/circuit_atlas.py validate examples/led-circuit.json
python3 tools/circuit_atlas.py analyze examples/led-circuit.json
python3 tools/circuit_atlas.py analyze examples/unsafe-led.json  # deliberately unsafe; emits a warning
python3 tools/circuit_atlas.py analyze examples/voltage-rail-conflict.json  # 3.3V/5V conflict, exits nonzero
python3 tools/circuit_atlas.py routes examples/wire-bridges.json
python3 tools/circuit_atlas.py routes examples/fanout-routing.json
python3 tools/circuit_atlas.py render examples/rotated-components.json -o rotated.svg
python3 tools/circuit_atlas.py render examples/led-circuit.json -o circuit.svg
python3 tools/circuit_atlas.py extract circuit.svg -o recovered.json
python3 tools/circuit_atlas.py netlist circuit.svg  # works directly on SVG
python3 -m unittest discover -s tests -v
```

Both the browser and the Python agent renderer use matched obstacle-aware wiring logic (`routing.js` and `tools/wire_routing.py` respectively). Moving a component recomputes wire geometry without changing pin connections. Route failures are visible; no trace is silently omitted. The test fixture [`examples/routing-obstacles.json`](examples/routing-obstacles.json) deliberately puts a breadboard in the path of two wires. [`examples/wire-bridges.json`](examples/wire-bridges.json) demonstrates distinct nets crossing without a junction: an insulated arc on the later wire provides an explicit visual bridge. Collinear wire overlaps are flagged because they can be ambiguous.

Diagnostics are deliberately conservative. A series resistor interrupts the direct supply net, but this analyzer cannot estimate current, validate resistor values, analyze powered outputs, or certify a circuit safe. Warnings identify only specific, observable wiring mistakes. The `unsafe-led.json` gallery example intentionally represents a circuit that should not be physically assembled as drawn. The `voltage-rail-conflict.json` example additionally exercises 3.3V-to-5V collisions; both are tested against the Python and browser rule engines.

The `netlist` command lists connected electrical nets, expanding internal breadboard buses and keeping passive component terminals separate. The `describe` command retrieves a single part's geometry, pin semantics, and provenance without dumping the entire catalog. These are connectivity tools, **not** physical simulation.

The electrical net model in `networks.js` intentionally does not infer electrical connections from touching or crossing wire geometry. Only explicit endpoints and the registry's declared conductive strips are merged. Its results are checked against the Python harness on all example diagrams. This is a topology tool, not analog circuit simulation or a complete hardware-safety checker.

The web editor displays Arduino mating-pad numbers **and** source-mapped signal names in the pin inspector. Selecting an entry highlights the exact pad on the canvas. The shared registry also declares repeated board-ground, reset, and auxiliary serial pads as connected nets; direct 5V-to-ground shorts are detected on both physical board footprints. These are narrow continuity checks, not a substitute for circuit simulation.\n\nThe web editor also exposes a browser harness for automation:

```js
window.CircuitAtlas.getRegistry();
window.CircuitAtlas.getDocument();
window.CircuitAtlas.loadDocument({version:1, components:[], connections:[]});
window.CircuitAtlas.validate(window.CircuitAtlas.getDocument());
window.CircuitAtlas.diagnostics();
window.CircuitAtlas.netlist(); // matches the Python netlist output, including internal buses
window.CircuitAtlas.exportSVG();
window.CircuitAtlas.inspectRoutes(); // pin paths, insulation bridges, and ambiguous overlaps
```

The harness accepts the [LED example](examples/led-circuit.json) and the [scale-accurate footprint gallery](examples/kicad-footprints.json), also accessible from the web app's sidebar. Component `id` must be unique; `type` must match a registry key; connector names are case-sensitive.

## KiCad footprint importer

A **reproducible, standard-library-only pipeline** converts KiCad footprint files into SVG primitives and physical pad coordinates. Eleven pinned footprint files plus a pinned Arduino symbol-to-pad table are included for reproducibility and future audit. No remote artwork is loaded at runtime.

```sh
python3 tools/sync_kicad.py --check  # prove bundled entries match source
python3 tools/sync_kicad.py --write  # regenerate all three entries
python3 tools/import_kicad.py sources/kicad/DIP-8_W7.62mm.kicad_mod \\
  --id dip8 --name 'DIP-8 footprint' \\
  --revision 7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd \\
  --source-url https://github.com/KiCad/kicad-footprints
```

**Scope:** KiCad 5-style footprint lines, arcs, circles, rectangular, oval, circular and rounded-rectangle pads, plated through-hole drills and surface-mount pads are supported. Fine-pitch SOIC numbers are placed on their own gold pads instead of colliding in the narrow central body; very small or single-row pads suppress labels. True rounded-pad radii are taken from the KiCad source. A PCB footprint is *not* a validated circuit part or a substitute for a breadboard-view illustration. The importer deliberately refuses unsupported pad shapes and duplicate pad numbers. See [source attribution](sources/kicad/README.md).

## Shared component registry

The [registry](registry/components.json) is the authority for component geometry and semantics. Every part has a name, category, size in SVG user units, pin locations/roles, vector artwork primitives, and artwork provenance. The breadboard also declares electrically connected groups of holes via `nets`. See [registry guide](docs/registry.md).

**Important:** the mini breadboard is a 10-column *conceptual model*, not an exact model of any physical breadboard. Connected strips are `a1…e1`, etc. Each rail `P1…P10` or `N1…N10` is continuous within the model. This makes simple continuity checks possible.

## Art and licensing

- Application code: **MIT**, see [LICENSE](LICENSE).
- Original artwork in the registry: **CC0-1.0**, see [ARTWORK-LICENSE.md](ARTWORK-LICENSE.md).
- Eleven imported [KiCad footprints](sources/kicad/README.md): **CC BY-SA 4.0**, with explicit KiCad library exception, pinned revision and creator attribution. Their converted registry shapes retain their original license. SVG exports embed an asset-provenance record and a connector-geometry-checked circuit document for round-trip editing.
- Imported artwork retains **its own per-asset license and provenance**. We do not relicense external art as CC0.
- Sources under evaluation include [Adafruit](https://github.com/adafruit/Fritzing-Library), [SparkFun](https://github.com/sparkfun/Fritzing_Parts), and [µsini diagrams](https://github.com/usini/diagrams). **Do not import Fritzing's own graphics** without further permission: its [FAQ](https://fritzing.org/faq) expressly restricts use in other software despite the separate CC BY-SA statement. See [licensing audit](docs/source-audit.md).

The component picker now shows the actual registry vector artwork, not generic placeholder glyphs. The goal is a hybrid catalog: keep common parts bundled, lazily retrieve uncommon vetted sources by immutable content hash, cache their assets, and embed the chosen artwork in exported SVG diagrams. That system is planned, not yet implemented.

## Next priorities

1. Add manufacturer-derived **assembled-board illustrations** with verified connector labeling. The new Arduino Uno R3 and Nano mating footprints solve physical connector placement but deliberately do not masquerade as assembled boards or pinout diagrams. Expand the footprint pipeline to newer KiCad formats.
2. Support versioned external asset manifests and hash-pinned, cacheable on-demand imports.
3. Build deeper electrical-rule checks, board variant selection, layout controls, and circuit examples.
4. Avoid collinear wire overlaps via routing penalties, add user-adjustable waypoints and expand browser screenshot comparisons.

## Conditional switch hazard analysis

Normally-open momentary switches do not conduct at rest. However, the
editor and Python harness now find the **fewest simultaneous switch presses**
(up to four) that could connect a board's 5V or 3V3 rail directly to ground,
or 5V to 3V3. The analysis respects breadboard buses and resists inventing
conductivity through resistors or diodes. These are conditional warnings,
not permanent shorts. Try **Find a short requiring two switch presses** in
the gallery or run:

    python3 tools/circuit_atlas.py analyze examples/switch-dependent-short.json

This is topology analysis, not current simulation or certification of safety.

## Tests and deployment

[GitHub Actions](.github/workflows/test.yml) runs Python tests, JavaScript syntax checks, harness validation and sample SVG generation. The site deploys automatically through GitHub Pages after changes to `main`. Regression tests cover both Python and browser crossing notation, portable SVG bridge geometry, and inclusion of routed detours within export bounds.

## Programmatic fault locations

All modeled electrical diagnostics now expose structured `endpoints` with exact
component and registered pin identifiers. Switch-dependent faults additionally
contain `switches` identifying the necessary button closures. Browser and
Python analyzers use the same ordering and are regression-tested for parity.
These are electrical topology references, not fabricated image coordinates.

**Rights correction:** The previously imported Fritzing board artwork was removed because its cross-software redistribution permissions were disputed. It has been replaced with an Arduino-authored board SVG from the [official, pinned documentation source](sources/arduino/README.md) under CC BY-SA 4.0. The 32 main header positions are independently checked against KiCad; 12 auxiliary positions still require manufacturer confirmation.

## Populated Nano artwork

The official Arduino Nano vector uses 95 native SVG paths, not a bitmap or placeholder. Its 30 physical pad centers are registered against the pinned KiCad Nano footprint with less than 0.05 Atlas units of drift, while 30 separate CC0 annotations identify the mapped signals. Rebuild and verify with `node tools/import_nano.mjs --check`; select **Inspect the populated Arduino Nano** in the example gallery.


### More official footprints on demand

Open **Component library → Add 20 licensed KiCad footprints** to extend the
library from 20 bundled parts to 40. The pack includes larger through-hole
integrated-circuit footprints, fine-pitch packages, miniature passive-component
land patterns and pin-header mating footprints. Every footprint comes from
a pinned and attributed KiCad library file, is converted to safe editable
vectors, and has digest-verified, physical pad coordinates. Previously loaded
source files are cached locally for offline reuse. The Python agent harness
recognizes these parts automatically; read [the registry contract](docs/registry.md)
for detailed source and electrical limitations. These are **PCB footprints**, not
photorealistic assembled components or device-specific electrical pinouts.
