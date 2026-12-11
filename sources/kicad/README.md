# Pinned KiCad footprint source (redistributed)

The eleven files in this directory are copied verbatim from the official
[KiCad footprint repository](https://github.com/KiCad/kicad-footprints)
at commit `7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd` (2 October 2020).

| File | Original source |
|---|---|
| `DIP-8_W7.62mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_DIP.pretty/DIP-8_W7.62mm.kicad_mod) |
| `DIP-14_W7.62mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_DIP.pretty/DIP-14_W7.62mm.kicad_mod) |
| `DIP-16_W7.62mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_DIP.pretty/DIP-16_W7.62mm.kicad_mod) |

| `SOIC-8_3.9x4.9mm_P1.27mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_SO.pretty/SOIC-8_3.9x4.9mm_P1.27mm.kicad_mod) |
| `SOIC-14_3.9x8.7mm_P1.27mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_SO.pretty/SOIC-14_3.9x8.7mm_P1.27mm.kicad_mod) |
| `SOIC-16_3.9x9.9mm_P1.27mm.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_SO.pretty/SOIC-16_3.9x9.9mm_P1.27mm.kicad_mod) |
| `TO-220-3_Vertical.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Package_TO_SOT_THT.pretty/TO-220-3_Vertical.kicad_mod) |
| `R_0805_2012Metric.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Resistor_SMD.pretty/R_0805_2012Metric.kicad_mod) |
| `C_0805_2012Metric.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Capacitor_SMD.pretty/C_0805_2012Metric.kicad_mod) |
| `Arduino_UNO_R3.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Module.pretty/Arduino_UNO_R3.kicad_mod) |
| `Arduino_Nano.kicad_mod` | [Source](https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Module.pretty/Arduino_Nano.kicad_mod) |

**Creator:** KiCad library contributors.

**License:** [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/legalcode), including its [KiCad library exception](https://www.kicad.org/libraries/license/).

These original footprints and their transformed registry graphics remain
subject to their own license, not the MIT code license nor the CC0 license
on Circuit Atlas original artwork. Their use in generated circuit designs
benefits from KiCad's published output exception; republishing the converted
library entries themselves requires attribution and share-alike.

**What they represent:** mechanically scaled PCB pad and silkscreen layouts:
2.54 mm pin pitch and 7.62 mm row spacing for the DIP series, 1.27 mm
pin pitch for the narrow SOIC series, 2.54 mm for TO-220-3, and 0805
(2012 metric) surface-mount resistor/capacitor land patterns. These are not
realistic plastic packages, solderless breadboard views, or circuit schematics.
Source art is reproduced locally; nothing is downloaded in the running editor.

**Regenerate:** `python3 tools/sync_kicad.py --write`.

## Arduino mechanical mating footprints

The Uno R3 and Nano Module source files were copied from the **same pinned KiCad revision** as the other nine assets. The converted components use the source board perimeter and copper pad centers at 14 vector units per millimeter, with no invented connector positions. Their source footprints contain 32 and 30 numeric pad identifiers, respectively.

These are **mating footprints** for circuit-board layout, not photographs, assembled-board models, or Arduino pinout diagrams. Pad number `28` in the Uno module is an upstream footprint pad identifier, **not** digital pin 28. The artwork deliberately does not scatter numbers across the board outline; identify connectors with the editor's pin inspector. The original simplified `uno` illustration is retained separately and remains nonmechanical.

The source footprints do not establish manufacturer-verified accuracy of the finished populated board. **Electrical names** are joined from the separate, pinned [KiCad MCU_Module legacy symbol](https://github.com/KiCad/kicad-symbols/blob/4e17d7595f9691d45d97aea8ad64572652fb5bed/MCU_Module.lib), retained as a compact [symbol-to-pad mapping](module-symbol-pin-map.json). The Nano v3.x symbol is an upstream alias of Nano v2.x. The importer verifies that every pad has exactly one mapped name. Selecting a pin in the inspector highlights its pad; overlapping ground, reset and auxiliary serial signals share modeled electrical nets. The 5V/GND checks use mapped pad identities, but are **not** comprehensive safety validation. Their derived art and pin mapping retain CC BY-SA 4.0 attribution in exported SVG metadata.
