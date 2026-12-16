# Agent-published project delivery

The Circuit Atlas editor now accepts **public, immutable, versioned project archives** through one-tap links. This is for large researched/edited diagrams that cannot safely fit in the 12 kB inline `#ca=` handoff. It does **not** use Compose, a login, a backend inbox, unsolicited push notifications, or an editable remote copy.

## Source-bounded 0066 phone examples

These two exact, public snapshots have been committed under `deliveries/`:

- [Open the Heltec LoRa 32 V2-family reference directly in Circuit Atlas](https://udeudeude.github.io/arduino-svg/?delivery=29972aa02d5f2eb02eb352791317fd77446a88430c459c075c8030e49706de4e) (36 registered contacts, no external wiring; actual kit board revision to confirm).
- [Open the FM functional reference directly in Circuit Atlas](https://udeudeude.github.io/arduino-svg/?delivery=afa45695801fe13e0cf85e38a1d045b8a2dfed2d59e5d2da24b5fe422e78708d) (zero verified PCB contacts, no invented wires).

They are independent editable projects, **not** a confirmed interconnection or complete kit assembly. The content-addressed URLs become usable when the pull request containing their files and the importer has been merged and deployed. These source notes are author-provided, not independently certified.

## Agent workflow

1. Build or revise an editable `.project.json` using `tools/project.mjs` or `tools/agent-revise.mjs`, with exact registered contact identities, source notes and no inferred physical jumpers. Run independent Python `tools/circuit_atlas.py validate` and electrical inspection.
2. Run `node tools/deliver.mjs revised.project.json`. It rechecks registry contracts and the complete electrical graph and stages **`deliveries/<SHA-256>.project.json`** without overwriting existing bytes. The command prints the exact filename, digest and URL.
3. Explicitly review the artifact for private data. **Commit that exact file to this public GitHub repository and wait for the Pages deployment to succeed.** The CLI does not commit or publish automatically; a printed link is not proof that the file exists online.
4. Send the resulting `https://udeudeude.github.io/arduino-svg/?delivery=<SHA-256>` URL to the user's iPhone. They tap the link. The browser downloads the same-origin archive, streams at most **2,000,000 bytes**, verifies its complete SHA-256, verifies the included registry contracts and validates the editable graph. Existing drafts require an explicit **Open project** choice; declining keeps the original. Accepted imports retain up to eight local previous drafts with Restore.
5. The user can edit the project with the usual contact-inspection and wiring tools, export a new archive and return it to the agent for further revision. New versions get new digests, rather than altering the published revision.

## Safety and privacy

- The published JSON is **public and readable** by anyone with its URL or repository access. Do not stage confidential notes, credentials, private project names, personally identifying information, or proprietary source code.
- Only `./deliveries/<64-lowercase-hex-digest>.project.json` under the editor's **own origin** may be fetched. The identifier is not a remote URL. Fetch requests omit cookies and forbid redirects. A missing file, changed file, oversized response, malformed JSON, incompatible registry or invalid wiring leaves the current local draft unchanged.
- SHA-256 confirms that the delivered bytes match the link, **not** that a cited source, component dimension, electrical connection or build instruction is accurate. Source claims retain their own unverified/recheck markers. Do not infer a real jumper, supply polarity or safe solder location from an electrical graph.
- The system is still **user-mediated**, not remote live synchronization. Publishing is separate from opening; sharing an uncommitted file does not work. Offline use requires a prior successful download and saved local draft.
- 375-pixel Chromium and desktop browser tests exercise the full import, refusal, draft backup and restore; no evidence of native iPhone Safari verification is claimed.

## Reproducible tests

```sh
node tests/hosted_delivery.mjs
node tests/hosted_delivery_browser.mjs
node tools/deliver.mjs path/to/project.project.json --destination /tmp/atlas-deliveries
```

The browser test generates a **real source-attributed Heltec 36-contact project larger than inline URL limits**, publishes it into its temporary local test server, opens it at 375 pixels and on desktop, rejects a changed-byte response and restores the preexisting draft. The fixture is removed afterward.
