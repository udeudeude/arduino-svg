# Circuit Atlas: user-value roadmap

This supersedes feature-count-driven priorities. Each item is a user-visible outcome, not a claim of completion.

| Rank | Outcome | Current evidence | Next acceptance test |
|---|---|---|---|
| 1 | Describe an idea and receive a buildable circuit design | **Partial:** bounded Uno/Nano red-LED/button templates; understands counted red LEDs and two basic intent phrases; explicitly rejects unsupported timing and shows exact default demonstration behavior; only red-LED loads modeled, firmware not compiled | Give a previously unseen request; verify chosen parts, electrical paths, resistor sizing, assumptions and code behavior; reject unsupported requests without inventing circuits |
| 2 | Beautiful, realistic, physically accurate hardware illustrations | **Partial:** official populated Uno/Nano SVG and KiCad-derived footprints; generic LED/resistor/button illustrations are conceptual | Side-by-side compare each SVG to primary mechanical/artwork references; validate USB, outline, headers, dimensions, component orientation and connector coordinates; inspect at iPhone and print sizes |
| 3 | Design using actual inventory | Not integrated | Read canonical gear inventory and distinguish available, uncertain, and missing parts |
| 4 | Interactive assembly instructions | Not built | Show physical hole-by-hole wiring with checked steps, not merely schematic connectivity |
| 5 | Photograph a circuit and reconstruct it | Not built | Separate visible evidence from occluded or inferred connections |
| 6 | Excellent iPhone workshop editor | Partial | Real iPhone Safari tests for selection, drag, rotate, Compose keyboard, legibility and accessibility |
| 7 | Generate and check Arduino firmware | Partial | Compile and hardware-test generated sketch; verify code matches wiring and desired behavior |
| 8 | Broad licensed component catalog | Partial | Import a new audited part without hardcoding, preserve provenance, dimensions and offline portability |
| 9 | Interactive troubleshooting | Mostly absent | Given a measured fault, propose safe diagnostic measurements and revise the design based on evidence |
| 10 | Durable portable project record | Partial | Round-trip circuit, code, notes, photos, bill of materials and revisions without loss |

## Execution principles

- **Design vs illustration:** a visually plausible diagram is not evidence of electrical correctness.
- **Source fidelity:** manufacturer artwork, footprint geometry, and schematic semantics must remain separately traceable.
- **No false claims:** only call a design buildable after its relevant electrical limits and assembly topology have been checked.
- **Human-scale verification:** a technically correct board that cannot be read or manipulated on an iPhone is not a satisfactory result.
- **First two workstreams:** (1) grow the bounded intent-to-design workflow with explicit assumptions and electrical checks; (2) audit and replace conceptual part artwork against source references, without changing verified board pin geometry.

## Current work

- Priority 1: Supports bounded blinking-LED and button-controlled-LED intentions, including ordinary phrasing such as “two red LEDs”. A single explicitly requested nominal resistor value is honored for each red LED only if it passes worst-case current checks at the selected ceiling; unsafe values are refused without changing the requested hardware. The 375px Compose preview exposes actual assigned physical pins, resistor/current assumptions, and the **specific** uncompiled demonstration behavior (including potentially surprising button/LED pairing). Explicit custom timing and steady-state requests are rejected rather than ignored. These are editable topology templates, **not** a general natural-language design system or a compiled/verified program.
- Priority 2: The populated Uno/Nano and KiCad footprints remain source-backed; generic LED/resistor/button illustrations remain conceptual, not verified mechanical drawings. **Modeled resistor color bands** now depict the actual Compose-selected E12 nominal value with an explicit ±5% tolerance assumption, using [Panasonic's four-band table](https://industrial.panasonic.com/ww/ds/resistor-color-code-calculator). Unknown or conflicting resistance labels retain neutral bands. New compositions persist nominal ohms and assumed tolerance on each resistor, so moving or rotating it does not erase its value-coded artwork merely because the global circuit estimate was invalidated. This is a modeled nominal specification, not a measurement of the physical resistor. This improves electrical legibility but does **not** certify the physical resistor, its rating, or its mechanical size.
