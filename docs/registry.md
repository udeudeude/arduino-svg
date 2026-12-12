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
- The Inspector **Find a pin** filter searches ID, signal aliases, and role for parts with 12 or more pins. The matching agent command is `python3 tools/circuit_atlas.py lookup D13 --part nano-populated`, or `lookup GND` for all parts. D1 never matches D10. Filtering does not alter nets or connector identifiers.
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

Diagram components optionally accept integer `rotation`: `0`, `90`, `180`, or `270` (clockwise in SVG screen coordinates). Omitting it means zero for older documents. Their `x` and `y` locate the **top-left of the rotated bounding rectangle**; width and height exchange at 90°/270°. The editor, Python renderer, router, and inspector use transformed connector centers, but the canonical registry remains unmodified. Captions stay horizontal. Both standalone SVG and diagram JSON preserve the rotation field.

Pin IDs are electrical identity; artwork coordinates are a rendering concern.
The web editor preserves legacy version-1 documents from the initial prototype.

## Electrical diagnostics

The browser and Python harness run matching topology-only rules
(`electrical.js` and `tools/electrical.py`), with 26 cross-language
regression scenarios. Electrical nets join explicit wire endpoints and
declared internal conductors, regardless of visual wire crossings.

Only recognized **board power pins** are classified as supplies:
`GND`, `5V`/`+5V` and `3V3` on the original Uno illustration or
source-verified Uno R3/Nano mating footprints. Breadboard rail colors
are *not* assumed to represent a particular voltage.

- `POWER_SHORT` (error): ground and a 5V or 3V3 contact share a net,
  including through another board or a breadboard strip.
- `POWER_RAIL_CONFLICT` (error): 3V3 and 5V power contacts share a net.
- `LED_NO_LIMITING_RESISTOR` (warning): a bare LED is directly across
  either 5V/GND or 3V3/GND without a series resistor.
- `LED_REVERSED` (warning): a bare LED is reversed across these rails.
- `SWITCH_POWER_SHORT` (warning): closing normally-open momentary
  pushbuttons connects 5V or 3V3 directly to ground.
- `SWITCH_RAIL_CONFLICT` (warning): closing buttons joins 5V and 3V3.
- `SWITCH_LED_NO_LIMITING_RESISTOR` (warning): closing up to four switches can connect a bare LED across the supply rails without a current-limiting resistor.
- `SWITCH_LED_REVERSED` (warning): switches can reverse-connect an LED across the supply rails.

Switch diagnostics name a shortest set of up to four button presses.
They search the existing net topology, including breadboard buses and
cross-board connections, without enumerating every switch configuration.
LED analysis traces the anode and cathode separately, never pretending that the diode itself conducts between nets. A resistor in either path prevents a false warning. The reported switch combination is a witnessed valid path, not necessarily the globally fewest buttons if different paths overlap. See `examples/switch-led-hazard.json`.
Series resistors interrupt direct shorts; a known permanent rail short
suppresses duplicate conditional warnings. Try
`examples/switch-dependent-short.json`. This does not simulate switch
timing, firmware, or real currents.

Messages identify actual board/pin endpoints. Repeated ground contacts
are deduplicated, and a power conflict suppresses redundant LED warnings
on that affected net. Run the deliberately unsafe
`examples/voltage-rail-conflict.json` in the gallery or agent harness.

**Limitations:** These checks do not model current, component values,
switch timing, digital outputs, firmware, external supplies, rail
protection, or voltage regulation. Two independently driven boards
sharing their nominal 5V rails may also be unsafe, but no warning is
inferred without sufficient information. A clean result does not
certify electrical safety.

## Label-aware wire clearance

An optional component label is drawn above its original artwork. The web
editor and Python renderer both reserve extra top clearance and an estimated
label width as routing obstacles, instead of drawing wires through captions.
This is a visual heuristic based on 12-unit system-font text, not a
typographic measuring engine; extremely long or unusually shaped labels
may still need manual placement.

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

## Scale-accurate KiCad footprint entries

Nine mechanically scaled components are now included: `dip8`, `dip14`, `dip16`, `soic8`, `soic14`, `soic16`, `to220`, `r0805`, and `c0805`. Their sources are pinned and vendored in [sources/kicad](../sources/kicad/README.md). Regenerate them with `python3 tools/sync_kicad.py --write`; verify any proposed changes with `--check` and the regression tests. Their pads use 14 SVG units per millimetre. DIP parts preserve 2.54 mm pitch and 7.62 mm row spacing; SOIC parts preserve 1.27 mm pitch; the TO-220-3 preserves its 2.54 mm pad pitch. 0805 surface-mount land patterns preserve the footprint's original copper-pad widths, spacing, and rounded corners. The pin centres therefore align geometrically with the authored copper pads.

Unlike the original illustrations, these have `render: "kicad-footprint"`, `pinDisplay: "none"`, and an `artwork.representation` value of `pcb-footprint`. The web editor still overlays *transparent, interactive hit targets* while suppressing misleading duplicate gold dots over the actual drill holes. The exported SVG contains editable copper-pad and silkscreen primitives and a machine-readable `circuit-atlas-provenance` metadata element listing the source, revision, author and license for every part type used.

Exports from both renderers now fit the content bounds with a margin; the original component coordinates do not change. Empty diagrams continue to use a 1000 by 700 unit sheet.

**Licensing:** These nine adapted entries are Creative Commons Attribution-ShareAlike 4.0, subject to the KiCad library license and its electronic-design-output exception, not the registry's original-art CC0. See [official license](https://www.kicad.org/libraries/license/). Avoid confusing a PCB land pattern with a complete integrated circuit or breadboard component.

## Automatic connector routing

The web and Python renderers use corresponding orthogonal routing engines in `routing.js` and `tools/wire_routing.py`. Connector locations come exclusively from the shared registry. A wire leaves its source component and approaches its destination through *escape stubs*, then a bend-penalized router keeps its intermediate segments outside every part's bounding box inflated by 16 SVG user units for the first wire, increasing by 8 units per subsequent wire (capped at a 64-unit clearance). This separates parallel paths in simple cases, but does not yet eliminate all wire-to-wire crossings. A fast search for zero-, one-, or two-bend routes precedes direction-aware shortest-path search on a sparse grid of obstacle boundaries.

The routing geometry is **view-only**: electrical identity remains the connection's pair of pins in the document. Moving, adding or deleting a part recomputes the visual route; it never silently rewires the circuit. For overlapping arrangements without a clear path, both renderers show a dashed red fallback. The editor additionally reports this in diagnostics. Since wires are not yet considered obstacles to each other, parallel paths can overlap; a future router will add crossing and separation semantics. Routes are illustrations and should not be interpreted as physical copper traces or validated printed-circuit-board clearance rules.

### Insulated wire crossings

`crossings.js` and `tools/wire_crossings.py` create matching vector bridge glyphs. If two orthogonal routed wires cross well inside their segments, the later wire gets a short curved jump with a background-colored knockout stroke behind its arc. The bridge exists only in the **rendered path**, never in the electrical graph. A geometric crossing does **not** create a junction, whether or not the two wires elsewhere belong to the same net. Connections are defined exclusively by diagram endpoints and component-internal conductive nets.

Crossings too close to a bend or connector are deliberately not decorated, since there is insufficient space for a legible arc. Collinear overlapping segments are instead reported to the editor and the `routes` agent command: unlike a perpendicular crossing, an overlap cannot be reliably clarified with one bridge. The route inspector exposes bridge and overlap coordinates for automated layout assessment.

Both browsers and the Python renderer also include all detoured wire points when computing the fitted SVG viewBox. This prevents an exported diagram from clipping a conductor that passes beyond the rectangular footprint envelope of the placed parts. The remaining outer margin accommodates jump arcs.


## Component picker thumbnails

Each entry in the component picker displays a scaled miniature of the **same sanitized registry SVG primitives** used on the canvas and in vector exports, with the tiny text intentionally omitted. This makes the distinction between conceptual drawings and physically dimensioned footprints visible during selection. The miniature artwork is built locally from the bundled registry and requires no network access, image files, or raster generation. Pin numbers for fine-pitch SOIC packages are overlaid on individual landing pads for legibility; through-hole DIP packages retain inset numbering.

## Source-backed Arduino board mating pads

Two `Board footprints` entries, `uno-r3-connector` and `nano-connector`, are generated from KiCad Module footprint data (revision `7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd`) at exactly 14 vector units per millimeter. Each `pins[]` record preserves the physical `id` used in KiCad pads and gains a `signal` field from the separate KiCad legacy symbol source (revision `4e17d7595f9691d45d97aea8ad64572652fb5bed`). For example, Uno R3 pad `28` has `signal: "D13"`; Nano pad `27` has `signal: "+5V"`. The inspector displays both numbers and names; the original numeric identifiers remain stable in JSON wiring connections.

The generated `nets` arrays explicitly join duplicated connector signals on the *same board*, such as multiple ground pins, Nano reset pins, and Uno A4/SDA headers. The `powerPins` mapping gives the board's 5V and ground pad identifiers for conservative direct-short checks. Both attributes are declarative and shared by the browser and Python harness. Their source URL and revision travel in `artwork.pinoutSourceUrl` and `artwork.pinoutRevision` and are embedded in portable SVG provenance. **A mating footprint is not an assembled-board depiction**, and neither these signal names nor continuity checks certify any external wiring as safe.


## Official populated Arduino Uno board

The `uno-r3-populated` representation now uses 202 editable paths and circles plus 32 independently generated CC0 pin labels, derived from [Arduino's official UNO R3 documentation vector](https://github.com/arduino/docs-content/blob/dab66ecbd6ad52cd742da6c19c5b6330a7f2caae/content/hardware/uno/boards/uno-rev3/image.svg), with its original CC BY-SA 4.0 license and attribution. The source is pinned and vendored for offline reimport. All 32 main shield-header positions are independently cross-checked against the KiCad board footprint (maximum difference 0.07 Atlas units); 12 auxiliary positions retain historical coordinates, pending independent confirmation. All 44 connector IDs and eight internal nets remain stable, preserving old diagrams. No Fritzing graphics remain in the application. Verify with `node tools/import_arduino.mjs --check` and see [provenance](../sources/arduino/README.md).

This is manufacturer-derived board **artwork**, not a manufacturer-certified fabrication drawing. Rights to Arduino trademarks are not conveyed.

## Structured electrical diagnostic locations

Every electrical fault reports `endpoints` as exact registry pin references,
for example `[{"component":"controller","pin":"5V"},{"component":"controller","pin":"GND"}]`.
For switch-dependent faults, `switches` lists the momentary switches whose
closure creates the hazard. Browser and Python diagnostics agree exactly.

In the editor, clicking a warning highlights its connector pads with red rings
and outlines the required switches in amber. Clicking the warning again clears
the selection. Those markers are editor-only and do not enter exported vector
artwork; they also do not imply that the analyzer checks general circuit safety.

## Official populated Arduino Nano board

The `nano-populated` component contains **95** individually editable paths from [Arduino's official Nano documentation vector](https://github.com/arduino/docs-content/blob/dab66ecbd6ad52cd742da6c19c5b6330a7f2caae/content/hardware/nano/boards/nano/image.svg), under CC BY-SA 4.0, and **30** independently authored CC0 functional pin labels. A deterministic importer registers the original horizontal image to the vertical Nano mating footprint from the pinned KiCad library; **all 30 connector centers agree within 0.05 vector units**. The original artwork and source revision are vendored. The underlying KiCad-derived signal identifiers, conductive nets and power contacts are reused without change. This is a populated-board SVG, but not a manufacturer-certified fabrication drawing. Verify using `node tools/import_nano.mjs --check`.

## Optional source-backed footprint pack (20 more parts)

The **Add 20 licensed KiCad footprints** control loads a separate, provenance-checked
pack on demand. It adds DIP-20/24/28/32, SOT-23 variants, SOT-89-3, LQFP-32/48/64,
0402/0603/1206 resistor lands, 0603/1206 capacitor lands and 1×4, 1×6 and 2×5 pin
header mating patterns to the twenty core entries. Parts are searchable in the
same component picker and are saved/exported with immutable pin identifiers.

The catalog `registry/optional-kicad.json` references exact KiCad footprints at
revision `7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd`, retaining the
upstream CC BY-SA 4.0 license (including KiCad's library exception). Copies are
vendored in `sources/kicad/extra/`. The browser verifies the actual **Git blob
digest** of every file before converting copper pads and published silkscreen to
editable, inline SVG; untrusted source SVG/HTML is never inserted. Successful
downloads are cached in local storage for subsequent offline sessions. A
first-time load does require local access to these repository files. The agent
harness loads and verifies the same pack automatically from its checked-in
source files, so it can inspect, render and recover a diagram containing optional
parts without relying on a network call.

**Important semantics:** these are *PCB land patterns*, not representative images
of assembled integrated circuits, populated boards, or a guarantee of electrical
function. Their pins are numbered **package contacts** and default to the
`passive` role; Circuit Atlas does not infer an integrated circuit's power
pins, specifications or pinout from a footprint. The importer refuses unsupported
rotated pads and duplicate copper-pad identities rather than silently miswiring.
Use `python3 tools/optional_kicad.py --check` and
`node tests/optional_kicad.mjs` to verify the source digests and cross-language
connector alignment. A portable SVG bundles all geometry, pin semantics and
source provenance even when the original optional pack is not loaded elsewhere.
However, reopening it *in Circuit Atlas* requires access to the corresponding
registered part definitions, which the browser loads on demand and caches.
