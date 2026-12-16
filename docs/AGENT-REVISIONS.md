# Source-aware ChatGPT revisions to editable Circuit Atlas projects

This workflow lets an agent **inspect**, **revise** and **deliver** a complete editable circuit to the phone editor without natural-language Compose. It does not assume physical jumper positions, safe voltages, or unverified HackerBox pad assignments.

## Reuse the real installed hardware registry

1. `node tools/project.mjs pack examples/hackerbox-0066-heltec-v2.json --evidence examples/hackerbox-0066-source-notes.json --output /tmp/0066.project.json`
2. `node tools/agent-revise.mjs inspect /tmp/0066.project.json --all-pins > /tmp/0066-inspection.json` to obtain the **exact SHA-256**, genuine hardware pin identifiers, pin coordinates, conductive nets, artwork provenance, source status and electrical diagnostics. Contact positions are local vector coordinates, **not** measured header edge offsets or actual jumper placement.
3. Research the actual board and propose a revision plan. `expectedSha256` must equal the inspection SHA-256 to reject stale edits. For an ordinary safe metadata edit, see [example plan](../examples/agent-0066-heltec-edit.json). Its example values require the current inspection digest if that field is used.
4. `node tools/agent-revise.mjs revise /tmp/0066.project.json examples/agent-0066-heltec-edit.json --output /tmp/0066-revised.project.json --audit /tmp/0066-revised.audit.json`. The action is **transactional**: rejected plans do not overwrite the source, and output files cannot name source or plan.
5. Give the phone user `0066-revised.project.json`; in [Circuit Atlas](https://udeudeude.github.io/arduino-svg/) use **Open**. The editor asks before replacing existing work, saves a bounded previous-draft history and keeps genuine editable pin geometry. The phone can export a further revised project archive for another agent pass.

## Operations

| Action | Required plan fields | Behavior |
|---|---|---|
| `add` | `component:{id,type,x,y}` | Add one registered part, optional label/rotation/resistor values; refuses duplicate IDs and unknown footprints |
| `move` | `id,x,y` | Change positions in SVG user units; does not imply millimeters or physically inserted leads |
| `rotate` | `id,rotation` | Restrict rotation to 0, 90, 180 or 270 degrees |
| `label` | `id,label` | Human-readable annotation, max 160 characters |
| `resistance` | `id,ohms,tolerancePercent` | Specify a genuine resistor with bounded resistance and tolerance |
| `connect` | `from:{component,pin},to:{component,pin},basis` | Only exact registered contacts; requires `user-instructed`, `source-stated` or `unverified` basis; `source-stated` additionally requires an ordinary source `URL` and `claim` |
| `disconnect` | `from,to` | Remove only the named electrical edge, in either direction |
| `remove` | `id` | Refuses deleting parts with wires unless `disconnect:"explicit"` is supplied |

Example explicit, **not physically verified**, connection operation:

```json
{
  "op": "connect",
  "from": {"component": "board", "pin": "D13"},
  "to": {"component": "resistor1", "pin": "1"},
  "basis": "unverified",
  "color": "#c45138"
}
```

The operation makes one **electrical graph edge**, not a solder joint or jumper-hole instruction. To assert `source-stated` you must additionally supply the exact public source URL and a bounded claim; this records an author claim, not certification.

## Guardrails and provenance

- Existing source notes survive, but **any agent edit** marks their status `needs-recheck`. A bounded revision receipt persists in the editable graph. A separate audit contains the input and output digests, applied operations, component and connection counts, source-review state and electrical diagnostics.
- Structural checks run before and after editing, using the same Python validator as the editor. A genuinely **new electrical error** blocks delivery unless `--allow-electrical-errors` is explicitly set, and even then the audit does not claim the design is safe. No topology is inferred from artwork geometry.
- Portable archives preserve exact pin coordinates, conductive nets, power declarations and artwork licenses against the installed registry. If installed registry semantics change, import refuses silently reinterpreting old wiring.
- This is **file-mediated** handoff, not autonomous publishing to the iPhone or automatic synchronization. An exported archive is not a signed hardware specification or proof of real-world assembly.
- Tests include exact-contact refusal, repeated operations and rollback, source attribution downgrade, stale-edit rejection, complete archive roundtrip, and actual 375px/desktop Chromium import, screenshot and restored prior drafts. Actual native iPhone Safari and real kit wiring still require physical testing.

Source boundaries for the HackerBox reference: [official kit listing](https://hackerboxes.com/products/hackerbox-0066-radio-star), [official assembly guide](https://www.instructables.com/HackerBox-0066-Radio-Star/), [source audit](HACKERBOX-0066.md). The kit's exact populated board revision, FM pads and antenna termination must be checked before making real connections.
