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
| 2 | Separate physical, schematic, and assembly representations | Missing | Open |
| 3 | One shared electrical circuit model across representations | Partial | Open |
| 4 | Fundamentally improve composition and legibility | Partial | Open |
| 5 | Source-verified vector artwork and licensing | Partial: Uno/Nano source-derived; others illustrative | **Partial:** breadboard socket geometry tied to 2.54mm Fritzing graphics standard, original CC0 SVG housing **not** manufacturer-verified |
| 6 | Complete agent create/open/edit/inspect/validate/render/export harness | Partial: CLI exists | Open |
| 7 | Direct ChatGPT-to-app editable project handoff | Missing | Open |
| 8 | Agent-driven licensed component acquisition and registration | Partial | Open |
| 9 | Source-backed documentation-to-circuit research | Partial | Open |
| 10 | Round-trip human/agent editing and project synchronization | Missing | Open |
| 11 | Exact breadboard-hole placement and internal connectivity | Missing | **Partial:** pin centers and preserved bus nets for two calibrated boards; component lead insertion and physical jumper plans **not** implemented |
| 12 | Conventional accurate electrical schematics | Partial | Open |
| 13 | Verified stepwise physical assembly instructions | Partial, not physical | Open |
| 14 | Electrical specifications and engineering calculations | Partial | Open |
| 15 | Arduino firmware generation, pin checking, compilation | Partial, uncompiled | Open |
| 16 | Simulator and troubleshooting integration | Missing | Open |
| 17 | Portable project records, sources, firmware and revision history | Partial | Open |
| 18 | Task-centered mobile workspace | Partial | Open |
| 19 | Readable touch selection, rotation, wiring, and navigation | Partial | Open |
| 20 | Simultaneous useful overview and detail | Partial | Open |
| 21 | Actual iPhone Safari testing | Untested | Open |
| 22 | HackerBox 0066 FM receiver project | Missing | Open |
| 23 | HackerBox 0066 Heltec LoRa32 experiments | Missing | Open |
| 24 | HackerBox 0066 dimensioned ground-plane antenna | Missing | Open |
| 25 | End-to-end research-to-editable-iPhone-project acceptance | Missing | Open |

## Scheduled slots
| Slot | Local hour (ET) | State | Concrete change / evidence / deficiencies |
|---:|---|---|---|
| 01 | 2026-12-15 18:00 | **COMPLETED** | [PR #81](https://github.com/udeudeude/arduino-svg/pull/81), merge `dc902380bbcfaa4ed47a3ddad5edd15af8e834c4`: calibrated 120- and 420-hole breadboards at 2.54mm pitch (14 units/mm), mini center channel 7.62mm; retained legacy designs without conversion, offered reversible one-click upgrade preserving wire endpoints, bus nets, Undo and vector round-trip. [Pull-request checks passed](https://github.com/udeudeude/arduino-svg/actions/runs/49671374231) and [actual 375px/desktop screenshots](https://github.com/udeudeude/arduino-svg/actions/runs/49671374231/artifacts/16939579579) were visually inspected, compared to user's original and source. [GitHub Pages deployment succeeded](https://github.com/udeudeude/arduino-svg/actions/runs/49671615617) on merge revision; production rerun [here](https://github.com/udeudeude/arduino-svg/actions/runs/49671618003). Limitations: housing and generic parts still illustrative, no component insertion, finger-size board holes unavailable at whole-circuit Fit, excessive empty mobile canvas, native Safari not tested, public site external fetch failed. |
| 02 | 2026-12-15 19:00 | Reserved | — |
| 03 | 2026-12-15 20:00 | Reserved | — |
| 04 | 2026-12-15 21:00 | Reserved | — |
| 05 | 2026-12-15 22:00 | Reserved | — |
| 06 | 2026-12-15 23:00 | Reserved | — |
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

## Current baseline and citations
- Pre-sprint main: `8d51ba72b71ffe66606a9142b29297b94c6d8451` (GitHub reports CI and Pages success, **not** independent app retrieval).
- Browser/mobile audit remains essential. The screenshot supplied by the user demonstrates visibly inconsistent board versus breadboard scale.
- Relevant official references: https://store.arduino.cc/products/arduino-uno-rev3 ; https://fritzing.org/fritzings-graphic-standards/ (0.1 inch physical breadboard pitch); https://hackerboxes.com/products/hackerbox-0066-radio-star ; https://www.instructables.com/HackerBox-0066-Radio-Star/
- Known open pull requests: #73 mobile exact-pin wiring; #11 old wire-routing work. Evaluate conflicts before merging.

## Review standard
Perform adversarial review from (1) user/visual designer, (2) novice assembler, (3) electrical/mechanical specialist. Reject inaccurate shapes and invisible controls. Do not generate raster artwork. Chromium screenshots are inspection evidence, not genuine iPhone Safari. Never depict nonverified electrical or physical connections as build-ready.
