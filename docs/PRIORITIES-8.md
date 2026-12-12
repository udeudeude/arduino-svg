# Eight priority runs

This ledger measures actual changes, not feature completeness. Each scheduled execution advances the numbered primary focus once; unfinished work remains in the open backlog. The runs began after the pin-search commit `9abbfb4`.

| Run | Focus | Evidence and status |
| --- | --- | --- |
| 1 | Conversational creation | Implemented a strict browser and command-line LED/pushbutton composer with shared registry pin resolution, assumptions, rejection of unsupported hardware, source-pad-aware component placement and consolidated ground-net wiring, and automated coverage. **Partial**: not open-ended language understanding or automated electronics design. |
| 2 | Licensed registry expansion | **Partial**: added an opt-in pack of 20 verified, pinned KiCad footprints (DIP, SOT, LQFP, passives, headers), increasing the available library from 20 to 40. Vendor-original source files are digest-checked; Python/JavaScript pin geometry is cross-checked, HTML/SVG injection avoided, offline source cache added. No generic package-to-device pinout mapping or thousands-of-parts search yet. |
| 3 | Publication-quality SVG appearance | **Partial**: shipped a separate editorial **Plate SVG** export with an original typographic hierarchy, source-and-license credits, publication margins and vector registration rules. Preserves manufacturer's original paths, connector geometry, wire routes, full semantic metadata, and SVG reopenability. Reviewed prior real-browser Nano, Uno and composition screenshots; corrected upside-down A/K labels when the composer's original LED symbols are rotated 180 degrees, without changing official physical silkscreen. Browser and Python renderers now agree. Source credits are deduplicated by author/license rather than removed. Tests verify layout boundaries, source credits and browser/Python round trips. Does not claim a new photorealistic component library or certified print output. |
| 4 | Intelligent electrical design | **Partial**: integrated a bounded, explainable LED resistor planner into Compose (web and agent command line), with E12 selection against a modeled 4.75–5.25 V board rail, 1.8–2.2 V red LED forward voltage, and ±5% resistance tolerance. Estimates upper-bound pin and aggregate current, ideal resistor heating, stores structured assumptions in editable documents and portable SVG, clears stale assumptions on edits, rejects out-of-range current ceilings. Uses manufacturer Uno/Nano 20 mA pin recommendation as an independently linked limit; explicitly does **not** certify actual LED, supply, regulator, MCU port, or assembly. Also repaired a failing Plate credit regression to count actual artwork instances. |
| 5 | Automatic layout | Queued |
| 6 | iPhone interaction | Queued |
| 7 | Arduino code integration | Queued |
| 8 | Existing-design import | Queued |

After run 8, return to highest-value independent user-visible improvements. Never equate a green test run with verified physical safety or aesthetic excellence.
