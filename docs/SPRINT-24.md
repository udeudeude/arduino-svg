# Circuit Atlas: 24-cycle development sprint

**Authority:** User authorized 24 hourly cycles beginning 2026-12-15 18:00 America/New_York, ending with cycle 24 at 2026-12-16 17:00. Never extend without instruction. This document is the single source of truth for execution, not a completion claim.

## Execution invariant
Each scheduled execution owns exactly one numbered slot by its **scheduled local hour**, not by number of commits or retries. Record a slot as completed only after writing its actual results, and never create more than 24 slots. Before changes, read latest `main`, open pull requests, production revision and this ledger; avoid duplicate feature branches. A failed run still occupies its scheduled slot. Separate **code written**, **tests**, **actual browser screenshots**, **merged revision**, **GitHub Pages deployment** and **native Safari** assertions. Check live exports and project serialization. A commit is not proof of usability.

## Milestones and acceptance tests

**A (tasks 1–5):** realistic board/component proportions at one documented millimeter-based scale; actual Arduino Uno Rev3 source silhouette, USB position and registered header coordinates; different physical/schematic/assembly views share stable part and pin identifiers; 375px and desktop screenshots judged for effective use, not just overflow.

**B (tasks 6–10):** ChatGPT can take researched source material, create a complete editable validated project via structured project specification, deliver a one-tap app URL, retrieve/revise it without relying on restricted natural-language Compose, and preserve provenance. No guessed connector semantics.

**C (tasks 22–25):** official Radio Star guide supports FM receiver, Heltec LoRa32 and 915 MHz quarter-wave antenna; correct wiring and dimensions with evidence and separated uncertain details. Deliver a complete editable project, inspect on phone, preserve all sources and manifest.

**Expansion (tasks 11–21):** physical breadboard holes and connectivity, conventional schematics, safe calculations, compile-checked firmware, simulation integration, documentation, reliable touch editor and native Safari verification if hardware is accessible.

## 25-task register
| # | Objective | Baseline assessed 2026-12-15 | Current |
|---:|---|---|---|
| 1 | Consistent real-world physical scale | Partial: inconsistent dimensions | **Partial:** new 120/420-hole physical variants at 14 units/mm and 2.54mm pitch; official Uno pads align, legacy and generic components still illustrative |
| 2 | Separate physical, schematic, and assembly representations | Missing | **Partial:** distinct physical editor, verified symbolic schematic, exact electrical-contact review, all from one saved model; assembly not a verified placement plan |
| 3 | One shared electrical circuit model across representations | Partial | **Partial:** symbolic and review views derive from same registry/connection graph without mutating SVG, JSON or Undo; no edit-through schematic yet |
| 4 | Fundamentally improve composition and legibility | Partial | **Partial:** separately reflowed 340-unit schematic on 375px phones with correct open-circuit gaps, distinct mode surfaces; physical small parts still unreadably small at Fit |
| 5 | Source-verified vector artwork and licensing | Partial: Uno/Nano source-derived; others illustrative | **Partial:** breadboard socket geometry tied to 2.54mm Fritzing graphics standard, original CC0 SVG housing **not** manufacturer-verified |
| 6 | Complete agent create/open/edit/inspect/validate/render/export harness | Partial: CLI exists | **Partial:** structured registry-validated CLI can now issue editable project URLs, alongside existing validate/analyze/render; no unified research-to-delivery orchestration |
| 7 | Direct ChatGPT-to-app editable project handoff | Missing | **Partial:** bounded UTF-8 share fragments open as fully editable projects (without Compose), including saved-draft decision, same-tab URL handling, CLI and Link button; no automatic publishing or live agent session |
| 8 | Agent-driven licensed component acquisition and registration | Partial | Open |
| 9 | Source-backed documentation-to-circuit research | Partial | Open |
| 10 | Round-trip human/agent editing and project synchronization | Missing | **Partial:** phone can return a new editable URL for agent continuation; no automatic bidirectional sync or remote change retrieval |
| 11 | Exact breadboard-hole placement and internal connectivity | Missing | **Partial:** pin centers and preserved bus nets for two calibrated boards; component lead insertion and physical jumper plans **not** implemented |
| 12 | Conventional accurate electrical schematics | Partial | **Partial:** source-net-supported Uno/Nano LED/resistor/button graphs (including calibrated breadboard buses); arbitrary topologies explicitly refused |
| 13 | Verified stepwise physical assembly instructions | Partial, not physical | **Partial:** literal electrical endpoint review, 44px touch targets and registered-contact magnification; actual lead insertion, jumper lengths and safe order NOT verified |
| 14 | Electrical specifications and engineering calculations | Partial | Open |
| 15 | Arduino firmware generation, pin checking, compilation | Partial, uncompiled | Open |
| 16 | Simulator and troubleshooting integration | Missing | Open |
| 17 | Portable project records, sources, firmware and revision history | Partial | **Partial:** portable share fragments and durable, bounded local backup stack for successive imports; still no portable consolidated project bundle or cloud history |
| 18 | Task-centered mobile workspace | Partial | **Partial:** distinct linked views plus 375px accessible share-decision and single-row visible backup restoration; whole-circuit physical magnification still weak |
| 19 | Readable touch selection, rotation, wiring, and navigation | Partial | Open |
| 20 | Simultaneous useful overview and detail | Partial | Open |
| 21 | Actual iPhone Safari testing | Untested | Open |
| 22 | HackerBox 0066 FM receiver project | Missing | Open |
| 23 | HackerBox 0066 Heltec LoRa32 experiments | Missing | Open |
| 24 | HackerBox 0066 dimensioned ground-plane antenna | Missing | Open |
| 25 | End-to-end research-to-editable-iPhone-project acceptance | Missing | **Partial foundation:** source-registered Uno diagram tested in phone Chromium via agent link, not yet an authoritative HackerBox 0066 research-to-device acceptance |

## Scheduled slots
| Slot | Local hour (ET) | State | Concrete change / evidence / deficiencies |
|---:|---|---|---|
| 01 | 2026-12-15 18:00 | **COMPLETED** | [PR #81](https://github.com/udeudeude/arduino-svg/pull/81), merge `dc902380bbcfaa4ed47a3ddad5edd15af8e834c4`: calibrated 120- and 420-hole breadboards at 2.54mm pitch (14 units/mm), mini center channel 7.62mm; retained legacy designs without conversion, offered reversible one-click upgrade preserving wire endpoints, bus nets, Undo and vector round-trip. [Pull-request checks passed](https://github.com/udeudeude/arduino-svg/actions/runs/49671374231) and [actual 375px/desktop screenshots](https://github.com/udeudeude/arduino-svg/actions/runs/49671374231/artifacts/16939579579) were visually inspected, compared to user's original and source. [GitHub Pages deployment succeeded](https://github.com/udeudeude/arduino-svg/actions/runs/49671615617) on merge revision; production rerun [here](https://github.com/udeudeude/arduino-svg/actions/runs/49671618003). Limitations: housing and generic parts still illustrative, no component insertion, finger-size board holes unavailable at whole-circuit Fit, excessive empty mobile canvas, native Safari not tested, public site external fetch failed. |
| 02 | 2026-12-15 19:00 | **COMPLETED** | [PR #82](https://github.com/udeudeude/arduino-svg/pull/82), merge `05fbd7287163f030abe4ce93284e64c8df064bc4`: Physical, Schematic and Assembly now share one immutable registered electrical model. Conventional Uno/Nano LED/resistor/button schematics and explicit refusal for unrecognized wiring; 340-unit independent phone diagram; registered contact-by-contact review with real pin magnification; calibrated breadboard conductive nets supported. [All branch checks passed](https://github.com/udeudeude/arduino-svg/actions/runs/49681118593) and [375px/desktop screenshots](https://github.com/udeudeude/arduino-svg/actions/runs/49681118593/artifacts/16946875682) visually inspected, including physical USB-left board and read-only schematic/assembly. **Adversarial rejection:** first rendering drew a full conductor THROUGH open switch/resistor/LED on mobile, and added selector height clipped Uno; fixed the underlying geometry and preserved full physical canvas, then reran CI. Still not a universal schematic, physical jumper plan or native Safari verification. |
| 03 | 2026-12-15 20:00 | **DID NOT RUN** | Scheduled attempt stopped at ChatGPT usage limit. No development, verification, or GitHub change; this still occupies its fixed scheduled slot. |
| 04 | 2026-12-15 21:00 | **DID NOT RUN** | Scheduled attempt stopped at ChatGPT usage limit. No development, verification, or GitHub change; this still occupies its fixed scheduled slot. |
| 05 | 2026-12-15 22:00 | **DID NOT RUN** | Scheduled attempt stopped at ChatGPT usage limit. No development, verification, or GitHub change; this still occupies its fixed scheduled slot. |
| 06 | 2026-12-15 23:00 | **COMPLETED** | [PR #83](https://github.com/udeudeude/arduino-svg/pull/83), merged `0b592e65bd09038ccb75bfb33cccd80462fc7712`: added shared browser/Node URL-fragment handoff, registry-validating `tools/share.mjs`, one-tap imported editable circuits without Compose, incoming draft choice and successive durable local backups (8 maximum, refusal rather than silent loss), explicit restore/dismiss, same-tab link navigation, mobile Link button and documentation. [Branch CI passed](https://github.com/udeudeude/arduino-svg/actions/runs/49715561495), including full Python/Node tests, agent CLI, actual 375px Chromium browser link import/rejection/reload/multi-draft restoration and [screenshot artifact](https://github.com/udeudeude/arduino-svg/actions/runs/49715561495/artifacts/16961426405), visually inspected after corrections. **Review-driven fixes:** oversized link prompt condensed; hidden previous-draft action brought into a compact one-row banner; sequential links now preserve earlier drafts. Still no live cloud synchronization, large-project link support, native iPhone Safari, or HackerBox 0066 wiring proof. [GitHub Pages deployed successfully](https://github.com/udeudeude/arduino-svg/actions/runs/49715884440) for production commit `6011e36b645b9fa1cdf63ba7d9ababe4efe14781`; [main browser and test jobs passed](https://github.com/udeudeude/arduino-svg/actions/runs/49715886219). Public-site independent fetch was attempted but the retrieval tool could not access the host. |
| 07 | 2026-12-16 00:00 | Reserved | — |
| 08 | 2026-12-16 01:00 | Reserved | — |
| 09 | 2026-12-16 02:00 | Reserved | — |
| 10 | 2026-12-16 03:00 | Reserved | — |
| 11 | 2026-12-16 04:00 | Reserved | — |
| 12 | 2026-12-16 05:00 | Reserved | — |
| 13 | 2026-12-16 06:00 | Reserved | — |
| 14 | 2026-12-16 07:00 | Reserved | — |
| 15 | 2026-12-16 08:00 | Reserved | — |
| 16 | 2026-12-16 09:00 | Reserved | — |
| 17 | 2026-12-16 10:00 | Reserved | — |
| 18 | 2026-12-16 11:00 | Reserved | — |
| 19 | 2026-12-16 12:00 | Reserved | — |
| 20 | 2026-12-16 13:00 | Reserved | — |
| 21 | 2026-12-16 14:00 | Reserved | — |
| 22 | 2026-12-16 15:00 | Reserved | — |
| 23 | 2026-12-16 16:00 | Reserved | — |
| 24 | 2026-12-16 17:00 | Reserved | — |

## Cycle 01 adversarial findings and next highest-impact work

1. **Source:** Arduino's official populated Uno vector and registered 2.54 mm shield pins were already present at baseline. Legacy breadboard art was disproportionately small because arbitrary SVG units were treated as physical units. Added separately calibrated physical components rather than silently corrupting saved documents. Original mini/half IDs remain for compatibility but are hidden from new-part picking.
2. **Rejected approximation:** Mini-board initial E/F trench was two pitches. The source-aligned 420-hole Fritzing model has **three** pitches = 7.62 mm, so both mini vector and connector coordinates were redrawn; tests compare the two.
3. **Verification:** all 120/420 pin IDs, electrical bus identities, 2.54 mm horizontal/vertical pitch, 7.62 mm center trench, physical Uno pad pitch within source tolerance, upgraded diagram JSON/SVG round-trip and original wire endpoints, and actual Chromium screenshots inspected at 375px/1366px.
4. **Remaining visual defects:** whole-circuit phone view ~22% with untouchable sockets, excessive empty vertical canvas, no physically verified jumper/lead insertion or case outline, generic components illustrative, native Safari not tested.
5. **Next:** non-destructive Physical/Schematic/Assembly representations with stable electrical identities (tasks 2-4), followed by actual socket placement and agent handoff. Do not default to minor toolbars or additional miscellaneous components.

## Cycle 02 critical review and next priorities

- **Visual designer:** independently checked real desktop and 375px Chromium images. Rejected an unreadable 820-unit scaled-down phone diagram; replaced it with a separately generated 340-unit symbolic layout. In the first revision, a 52px mode rail clipped the source-backed Uno in the normal physical phone view. Moved its entry to header **Views** and hid the rail until entering a nonphysical mode. On the final screenshot the Uno silhouette and USB are visible, and the Inspector is restored on returning to Physical.
- **Electrical specialist:** rejected a *dangerous illustrative error* in the first mobile schematic: a continuous drawn conductor passed through the resistor, LED, and open switch, falsely implying a short. Split the actual SVG path segments around each device; regression now asserts breaks at the individual contacts. The electrical model never contained that short, but the rendered symbol was unacceptably misleading. Desktop schematic already used broken leads.
- **Assembler:** an electrically faithful wire endpoint list is not enough to direct physical construction. Assembly now describes registered contacts only and clearly states that breadboard holes, actual lead insertion and safe build order remain unverified; tapping either endpoint magnifies the exact saved source contact.
- **Verification:** [branch tests and actual Chromium browser exercise](https://github.com/udeudeude/arduino-svg/actions/runs/49681118593) passed for head `3826b967ef4b52313b8c53f6a12d7a7dfbc09dfd`; [image artifact](https://github.com/udeudeude/arduino-svg/actions/runs/49681118593/artifacts/16946875682) inspected, not merely uploaded. [Merge](https://github.com/udeudeude/arduino-svg/commit/05fbd7287163f030abe4ce93284e64c8df064bc4). Pages publication should be checked separately for final main SHA; native Safari not tested and public site retrieval independent of GitHub still unconfirmed.
- **Next:** do not mistake linked reading modes for finished universal schematic or buildable physical wiring. Continue Milestone A with more consistent discrete-component physical geometry and verifiable lead-to-breadboard placement before broadening circuit inputs; rapidly follow with Milestone B's structured one-tap ChatGPT-to-app project handoff. Keep untouched supported/unsupported distinction.

## Cycle 06 review, evidence and next target

- **User/product designer:** Real 375px Chromium screenshots showed the first incoming-link prompt scattered text across lines, then revealed the previous-draft control was buried in toolbar overflow. Rebuilt a legible decision region and a visible dismissible restore strip. Rejected a second draft whose close button wrapped to a separate line; shortened the label and added an explicit one-row browser geometry regression. Latest screenshot inspection found both controls visible without hiding the Uno.
- **Assembler/educator:** The handoff link contains an *editable registry-backed electrical document*, not a photograph, but must not be taken as a validated real-world jumper plan. Visible status notes the need for independent component specification and placement checks.
- **Domain/security:** A link fragment is not sent in the HTTP request, but anyone with the URL can decode its project data. Browser rejects malformed/oversized or unknown-pin diagrams. Agent CLI invokes authoritative Python validator before producing a link; successive imports push earlier local drafts to a bounded, persistent stack. Backup failure aborts replacement. Neither custom external components nor live bidirectional synchronization have been implemented.
- **Verification:** [PR #83](https://github.com/udeudeude/arduino-svg/pull/83), [passed branch checks](https://github.com/udeudeude/arduino-svg/actions/runs/49715561495), [browser screenshot artifact](https://github.com/udeudeude/arduino-svg/actions/runs/49715561495/artifacts/16961426405), merged revision `0b592e65bd09038ccb75bfb33cccd80462fc7712`. All mobile checks are headless Chromium, **not** native Safari. Public live site independent retrieval remains unverified until attempted.
- **Next:** use this handoff infrastructure for a source-backed HackerBox 0066 circuit. Do not call the agent workflow complete until actual board components and connectors can be researched, mapped, validated and delivered. Continue consistent physical scale, lead-to-breadboard placement and generic schematic support in parallel with agent workflows.

## Current baseline and citations
- Pre-sprint main: `8d51ba72b71ffe66606a9142b29297b94c6d8451` (GitHub reports CI and Pages success, **not** independent app retrieval).
- Browser/mobile audit remains essential. The screenshot supplied by the user demonstrates visibly inconsistent board versus breadboard scale.
- Relevant official references: https://store.arduino.cc/products/arduino-uno-rev3 ; https://fritzing.org/fritzings-graphic-standards/ (0.1 inch physical breadboard pitch); https://hackerboxes.com/products/hackerbox-0066-radio-star ; https://www.instructables.com/HackerBox-0066-Radio-Star/
- Known open pull requests: #73 mobile exact-pin wiring; #11 old wire-routing work. Evaluate conflicts before merging.

## Review standard
Perform adversarial review from (1) user/visual designer, (2) novice assembler, (3) electrical/mechanical specialist. Reject inaccurate shapes and invisible controls. Do not generate raster artwork. Chromium screenshots are inspection evidence, not genuine iPhone Safari. Never depict nonverified electrical or physical connections as build-ready.
