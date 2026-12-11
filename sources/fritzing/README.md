# Pinned Fritzing populated-board vector source

The Arduino Uno R3 breadboard artwork, matching Fritzing part definition and
upstream license were copied unmodified from
[`fritzing/fritzing-parts`](https://github.com/fritzing/fritzing-parts/tree/27535f2fd02097be9bed229b75aa8e9be282a4a0)
at commit `27535f2fd02097be9bed229b75aa8e9be282a4a0`.

- Original artwork: `svg/core/breadboard/arduino_Uno_Rev3_breadboard.svg`
- Connector names and internal buses: `core/arduino_Uno_Rev3(fix).fzp`
- Original license: `LICENSE.txt`, Creative Commons Attribution-ShareAlike 3.0 Unported.

Credit: Fritzing Parts contributors. The normalized Circuit Atlas entry is
an **adaptation**, attributed as such in each export. Neither a manufacturer
fabrication drawing nor official Arduino-approved artwork is claimed.

`node tools/import_fritzing.mjs --check` verifies that the derived 644
vector primitives, 44 connector centers and 8 Fritzing-defined internal
buses still reproduce exactly from the pinned files. To regenerate after
an intentional source change: `node tools/import_fritzing.mjs`.
