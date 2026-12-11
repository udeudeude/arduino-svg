# Circuit Atlas

**Circuit Atlas** is an editable SVG-native electronics diagram editor with a machine-readable component registry and a command-line agent harness.

**Web app:** https://udeudeude.github.io/arduino-svg/

## What works

- Search a small growing library of **seven** components: Arduino Uno, a conceptual 10-column breadboard, LED, resistor, pushbutton, potentiometer and active buzzer.
- Place, drag, label, and delete components; click their gold connector pads to draw wires.
- Select and delete wires, undo and redo changes, zoom and fit the canvas.
- Import/export circuit JSON and export **self-contained, vector-only SVG**.
- Automatically save the draft locally in the browser.
- Load a sample circuit with **Example**.
- Detect direct Arduino Uno 5V-to-GND shorts, including paths through modeled breadboard buses.
- Use the same registry definitions (geometry, pins and artwork) in the browser **and** Python agent harness.

> The artwork is **illustrative**, not a scale-accurate mechanical drawing or a verified substitute for an electrical schematic. The seven starter assets are original vector primitives, not imports from Fritzing. Circuit analysis currently detects only a narrow class of direct shorts. It is **not** a general electrical safety checker.

## Try it locally

The app loads its registry and example with `fetch`, so run a local web server instead of opening the HTML file through `file://`.

```sh
python3 -m http.server 8000
# Open http://localhost:8000
```

No build process or external JavaScript dependencies are required.

## Agent harness

Both editor and harness read [registry/components.json](registry/components.json). A portable diagram consists of versioned JSON with component IDs, types, coordinates, and connections.

```sh
python3 tools/circuit_atlas.py catalog
python3 tools/circuit_atlas.py pins
python3 tools/circuit_atlas.py validate examples/led-circuit.json
python3 tools/circuit_atlas.py analyze examples/led-circuit.json
python3 tools/circuit_atlas.py render examples/led-circuit.json -o circuit.svg
python3 -m unittest discover -s tests -v
```

The web editor also exposes a browser harness for automation:

```js
window.CircuitAtlas.getRegistry();
window.CircuitAtlas.getDocument();
window.CircuitAtlas.loadDocument({version:1, components:[], connections:[]});
window.CircuitAtlas.validate(window.CircuitAtlas.getDocument());
window.CircuitAtlas.diagnostics();
window.CircuitAtlas.exportSVG();
```

The harness accepts the [LED example](examples/led-circuit.json). Component `id` must be unique; `type` must match a registry key; connector names are case-sensitive.

## Shared component registry

The [registry](registry/components.json) is the authority for component geometry and semantics. Every part has a name, category, size in SVG user units, pin locations/roles, vector artwork primitives, and artwork provenance. The breadboard also declares electrically connected groups of holes via `nets`. See [registry guide](docs/registry.md).

**Important:** the mini breadboard is a 10-column *conceptual model*, not an exact model of any physical breadboard. Connected strips are `a1…e1`, etc. Each rail `P1…P10` or `N1…N10` is continuous within the model. This makes simple continuity checks possible.

## Art and licensing

- Application code: **MIT**, see [LICENSE](LICENSE).
- Original artwork in the registry: **CC0-1.0**, see [ARTWORK-LICENSE.md](ARTWORK-LICENSE.md).
- Imported artwork, when introduced, will retain **its own per-asset license and provenance**. We will not mislabel external art as CC0.
- Artwork sources under evaluation include [Fritzing](https://github.com/fritzing/fritzing-parts), [Adafruit](https://github.com/adafruit/Fritzing-Library), [SparkFun](https://github.com/sparkfun/Fritzing_Parts), and [µsini diagrams](https://github.com/usini/diagrams). Their rights differ; no external source artwork has yet been bundled.

The goal is a hybrid catalog: keep common parts bundled, lazily retrieve uncommon vetted sources by immutable content hash, cache their assets, and embed the chosen artwork in exported SVG diagrams. That system is planned, not yet implemented.

## Next priorities

1. Import verified, mechanically accurate board artwork and map the source connector locations precisely; keep illustrative and mechanically faithful views distinct.
2. Support versioned external asset manifests and hash-pinned, cacheable on-demand imports.
3. Build deeper electrical-rule checks, board variant selection, layout controls, and circuit examples.
4. Add automated browser interaction testing and visual comparison screenshots.

## Tests and deployment

[GitHub Actions](.github/workflows/test.yml) runs Python tests, JavaScript syntax checks, harness validation and sample SVG generation. The site deploys automatically through GitHub Pages after changes to `main`.
