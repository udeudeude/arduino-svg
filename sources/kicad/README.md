# Pinned KiCad footprint source (redistributed)

The nine files in this directory are copied verbatim from the official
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
