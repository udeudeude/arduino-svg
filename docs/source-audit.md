# Source art audit: initial findings

Research notes to guide licensing decisions before importing artwork.
The registry now includes KiCad footprints and manufacturer-derived Arduino populated-board art. The earlier Fritzing graphics were removed after discovery of conflicting cross-application permission statements.

| Source | Relevant assets | License caveat |
|---|---|---|
| [Fritzing parts](https://github.com/fritzing/fritzing-parts) | Breadboard, schematic and board graphics | **Do not import into Circuit Atlas without explicit permission.** [Fritzing's official FAQ](https://fritzing.org/faq) explicitly says it does not currently permit use of its part graphics in other software systems, despite its CC BY-SA documentation. Ask Fritzing for an exception first. |
| [Adafruit Fritzing Library](https://github.com/adafruit/Fritzing-Library) | Breakout boards, sensors and controllers | Check library licensing and attribution before copying. |
| [SparkFun Fritzing Parts](https://github.com/sparkfun/Fritzing_Parts) | Sensors and breakout boards | Verify license at the actual asset, not only the GitHub repository level. |
| [µsini diagrams](https://github.com/usini/diagrams) | Arduino Uno, Raspberry Pi Zero and many controllers | **Conflicting signals:** the repository readme calls the drawings public domain, but the repository contains `LICENSE` with Mozilla Public License 2.0. Treat as unresolved until clarified; do not import as CC0 on the strength of the readme alone. |
| [fritzing-render](https://github.com/LeonFedotov/fritzing-render) | Agent-oriented Fritzing diagram rendering | Its license file includes GNU General Public License 3 text. Review dependencies and obligations before integrating its code. |

Before importing any asset: record source revision, original creator, SPDX
license, attribution text, SVG validity, connector locations and physical
fidelity. Prefer mechanical drawings for precise board outlines and Fritzing
artwork for breadboard illustrations. A polished picture with incorrectly
mapped pins is worse than a clearly simplified schematic.

## Verified licensing constraints (11 December 2026)

**Important correction:** Fritzing's [official FAQ](https://fritzing.org/faq) explicitly states, "we do not allow the use of Fritzing part graphics in other software systems at the moment." Its [parts library LICENSE](https://github.com/fritzing/fritzing-parts/blob/develop/LICENSE.txt) separately states CC BY-SA 3.0 for graphics. These statements are in tension. To avoid unjustified redistribution, treat Fritzing-sourced graphics as **not approved** for this application until the rightsholder grants permission or clarifies usage. The app must not simply hotlink assets to evade the restriction.

A strong alternative is the [KiCad official footprint library](https://www.kicad.org/libraries/license/), released as Creative Commons Attribution-ShareAlike 4.0. The published license permits using its data in generated circuit designs without imposing share-alike on those output designs. **Redistribution of converted footprint collections is different:** a redistributed derived registry component retains CC BY-SA 4.0, attribution, and source revision records. Footprints are physical connection geometry, not breadboard product illustrations. Keep those representations distinguished.

Arduino publishes [official Uno Rev3 dimensions, schematics and CAD files](https://docs.arduino.cc/hardware/uno-rev3/) and a [CC BY-SA 4.0 pinout document](https://docs.arduino.cc/static/c57a658e0f7afad334f6f73e82dfd83d/A000066-full-pinout.pdf). These are valuable dimensional and pin-identity references; copying the artwork requires respecting its license and trademarks.

## Rights-cleared replacement (11 December 2026)

The populated Uno now uses Arduino's own [CC BY-SA 4.0 vector](https://github.com/arduino/docs-content/blob/dab66ecbd6ad52cd742da6c19c5b6330a7f2caae/content/hardware/uno/boards/uno-rev3/image.svg) at pinned revision `dab66ecbd6ad52cd742da6c19c5b6330a7f2caae`. The Fritzing artwork and part source are removed from the working repository; the prior commit history preserves their provenance for audit. All 32 main header centers were compared with independent KiCad geometry; 12 auxiliary locations are still provisional. See [Arduino source audit](../sources/arduino/README.md).
