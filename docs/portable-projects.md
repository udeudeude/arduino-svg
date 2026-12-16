# Portable editable Circuit Atlas projects

A single-file `.project.json` is an **editable** circuit diagram and a snapshot of the connector and electrical-net contracts needed to interpret it. It is not an image, an electrical safety certificate, a physical build guide or cloud synchronization.

## Use it on a phone

1. In the editor select **Project** to save `circuit-atlas.project.json`. This includes the complete registered electrical document, physical pin coordinates, component sizes, conductive breadboard buses, power-pin declarations and artwork source/license metadata.
2. On your iPhone, select **Open**, then choose that `.project.json` file in Files. If you already have local work, Circuit Atlas asks before replacing it and saves the prior document in **Previous draft**. Declining leaves the document unchanged; lack of backup capacity blocks the import.
3. Edit the circuit normally. **JSON** remains a plain editable diagram; **Export SVG** remains a portable vector document with its existing metadata envelope. Neither feature is replaced.

Project import checks the current registry against the archive's pin coordinates and electrical connectivity, refusing changed contracts rather than silently reinterpreting the design. It then validates the entire project before replacing the current document. This does **not** independently verify source claims, unchanged drawn artwork or safe operating voltage. Use the included source URLs and the actual hardware for those checks.

## ChatGPT and agent workflow

```sh
python3 tools/circuit_atlas.py validate examples/hackerbox-0066-heltec-v2.json
node tools/project.mjs pack examples/hackerbox-0066-heltec-v2.json \
  --evidence examples/hackerbox-0066-source-notes.json \
  --title 'HackerBox 0066 Heltec V2 family' \
  --output /tmp/hackerbox-heltec.project.json
node tools/project.mjs inspect /tmp/hackerbox-heltec.project.json
node tools/project.mjs unpack /tmp/hackerbox-heltec.project.json \
  --output /tmp/hackerbox-heltec-restored.json
python3 tools/circuit_atlas.py validate /tmp/hackerbox-heltec-restored.json
```

This is a file transfer for diagrams that are too large or unsuitable for a `#ca=` link. ChatGPT can produce and revise the agent-readable archive directly and hand it to the user's iPhone. The same browser editor can inspect and edit it after import. A link still works for smaller diagrams. No Compose parsing is used in this workflow.

The optional source-note file uses the following structure:

```json
{
  "reviewStatus": "source-referenced",
  "sources": [
    {
      "url": "https://hackerboxes.com/products/hackerbox-0066-radio-star",
      "claim": "Source lists the FM receiver and Heltec LoRa board",
      "status": "source-stated"
    }
  ]
}
```

`source-stated` only means an author attributes that claim to that URL, **not** that the application has independently read and certified it. Use `unverified` for physical facts not established by the reference. The archive holds at most 40 source notes. After a manual electrical or physical edit, the editor marks imported notes `needs-recheck` instead of silently treating them as freshly reviewed. The sources survive ordinary JSON and Project exports for follow-up research.

## Compatibility and limitations

- Existing version-1 diagram JSON and portable SVG files still open exactly as before. The Project button produces a **new** archive format; it never silently changes the JSON button.
- The archive records relevant registry contracts and artwork credit **metadata**, not a complete copy of the source vector artwork or an encrypted/signature-secured proof. An editable archive can be changed by its author. Pin compatibility is tested on import against the current installed registry; missing or changed components are refused.
- Current browser imports are limited to 10 megabytes. Source evidence and other document metadata can increase size. File import is preferable to oversize share links, but this is not multi-device synchronization.
- No claims are made about buildable 0066 FM wiring, Heltec board revision, precise edge offsets, antenna tuning, soldering safety, or actual iPhone Safari testing. The kit workbench still contains separate source-bounded studies, not a fabricated combined netlist.

## Test gates

`node tests/portable_project.mjs` verifies immutable round-trips on the Arduino, Heltec and FM examples; altered contact geometry, net declarations and artwork licensing are rejected. `node tests/project_browser.mjs` exercises the actual file download, 375px Chromium import, user rejection, durable draft recovery, tampered-contract refusal, source-note invalidation after changes, and desktop rendering. GitHub Actions additionally validates packed/unpacked Heltec diagrams through the existing Python circuit validator. Native iPhone Safari is not covered.
