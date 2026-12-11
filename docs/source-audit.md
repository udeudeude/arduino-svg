# Source art audit: initial findings

Research notes to guide licensing decisions before importing artwork.
No third-party vector artwork has been imported into the starter registry.

| Source | Relevant assets | License caveat |
|---|---|---|
| [Fritzing parts](https://github.com/fritzing/fritzing-parts) | Electronic boards, breadboard and schematic artwork | Check the per-file and project license. Share-alike attribution obligations may apply. |
| [Adafruit Fritzing Library](https://github.com/adafruit/Fritzing-Library) | Breakout boards, sensors and controllers | Check library licensing and attribution before copying. |
| [SparkFun Fritzing Parts](https://github.com/sparkfun/Fritzing_Parts) | Sensors and breakout boards | Verify license at the actual asset, not only the GitHub repository level. |
| [µsini diagrams](https://github.com/usini/diagrams) | Arduino Uno, Raspberry Pi Zero and many controllers | **Conflicting signals:** the repository readme calls the drawings public domain, but the repository contains `LICENSE` with Mozilla Public License 2.0. Treat as unresolved until clarified; do not import as CC0 on the strength of the readme alone. |
| [fritzing-render](https://github.com/LeonFedotov/fritzing-render) | Agent-oriented Fritzing diagram rendering | Its license file includes GNU General Public License 3 text. Review dependencies and obligations before integrating its code. |

Before importing any asset: record source revision, original creator, SPDX
license, attribution text, SVG validity, connector locations and physical
fidelity. Prefer mechanical drawings for precise board outlines and Fritzing
artwork for breadboard illustrations. A polished picture with incorrectly
mapped pins is worse than a clearly simplified schematic.
