# One-tap editable project handoff

Circuit Atlas diagrams can be passed from an agent to the phone/desktop editor **without using Compose** and without a hosted project database. The agent validates a complete JSON diagram against the installed component registry and produces an editor URL containing the versioned document in its **fragment** (`#ca=...`). Unlike a query string, a URL fragment is not sent to the website in the HTTP request.

## Agent workflow

```sh
python3 tools/circuit_atlas.py validate examples/led-circuit.json
python3 tools/circuit_atlas.py analyze examples/led-circuit.json
node tools/share.mjs examples/led-circuit.json
```

The final command prints a complete `https://udeudeude.github.io/arduino-svg/#ca=...` link. For a local test server, pass `--base http://localhost:8000/`. The generated link is **not** a static SVG screenshot. Opening it creates the same editable parts and electrical endpoints as the validated JSON. Browser and command line share `circuit-handoff.js`, preserving UTF-8 labels and wire identity.

When there is no saved local draft, the editor opens the link immediately. If the browser already holds a draft, an **Open circuit / Keep my draft** choice appears. Accepting pushes the previous draft onto a durable local stack, available through a visible **Restore** reminder and **Previous draft** in the toolbar even after a reload. Successive links preserve up to eight earlier drafts and restore the most recent first; importing stops rather than discarding the ninth. Declining changes nothing. The consumed fragment is removed from the visible address after the choice. Within the editor, **Link** generates a link for the current diagram (clipboard, or a manual-copy dialog when clipboard access is denied). Both links remain editable.

## Continue an imported project by exact physical contacts

The phone editor exposes `window.CircuitAtlas.connectPins(from,to)` to agents and scripts operating an already loaded validated diagram, where each endpoint is `{component:'actual-component-id',pin:'registered-physical-contact-id'}`. The method returns `{ok:true}` after committing an editable wire or `{error:'...'}` for invalid or duplicate endpoints; `getDocument()` returns the resulting diagram for a new validated share link. Example for an official populated Uno and resistor:

```js
CircuitAtlas.connectPins(
  {component:'board',pin:'connector64'}, // verified Uno D3 physical header
  {component:'r1',pin:'1'}                // resistor lead
);
const edited=CircuitAtlas.getDocument();
const structuralErrors=CircuitAtlas.validate(edited);
```

This is not automatic synchronization and the method does not claim to validate electrical safety or physical jumper placement. Users can also start the same operation with **Wire** on a 375px phone: search and choose exact contacts without hitting tiny SVG pin circles. The former **Use selected pin** flow transitions into the same Wire inspector.

## Boundaries and cautions

- Link sharing is limited to **12,000 UTF-8 bytes of diagram JSON**, at most **16,000 URL-fragment characters**. Larger projects need portable SVG/JSON file transfer. Links with malformed or unsupported content are refused. This limit is intentional: mobile apps and messaging services handle very long URLs inconsistently.
- Supported components and contact identities must exist in this registry. The UI validates the entire linked graph before replacing anything. A structurally valid project is **not automatically safe**; check electrical diagnostics and actual component ratings before assembly.
- Anyone holding the URL can decode the included design. Do not include passwords, private notes, or secrets.
- The browser backup is local to that browser and device. It is **not cloud synchronization**. Changes made on the phone do not automatically appear in ChatGPT. For now, return an updated **Link** or exported SVG/JSON to continue an agent editing session.
- The URL does not certify physically buildable breadboard lead positions, assembly order, electrical operation or simulator compatibility.

## Acceptance checks

`node tests/handoff.mjs` checks Unicode round trips, wire preservation, oversized documents and malformed links. `node tests/handoff_browser.mjs` launches a real 375px Chromium browser and exercises fresh import, existing-draft refusal, acceptance, durable backup, restore, and invalid-link rejection. A real iPhone Safari device still requires separate verification.
