# HackerBox 0066 · Radio Star: editable Circuit Atlas evidence

**Status:** Source-based Heltec WiFi LoRa 32 V2-family connector reference implemented. It is a physical-pin reference, **not** the complete kit build or a verified external circuit. Do not interpret absent wires as instructions.

Open `examples/hackerbox-0066-heltec-v2.json` in Circuit Atlas or pass it to `node tools/share.mjs examples/hackerbox-0066-heltec-v2.json` to generate an editable, one-tap browser link. The CLI first performs the repository's electrical and structural validation.

## 1. What is actually established

HackerBoxes lists a **LoRa32 with integrated OLED and an SMA dipole antenna** in [kit 0066](https://hackerboxes.com/products/hackerbox-0066-radio-star). The vendor identifies a WiFi LoRa 32 **V2** family featuring ESP32, SX1276/SX1278, OLED and 36 header positions in two rows. Hardware versions V2.0 and V2.1 and frequency variants differ; the kit listing alone is insufficient to determine the revision of a particular board.

The editable `heltec-lora32-v2` vector is **original Circuit Atlas artwork**, drawn to a **50.2 × 25.5 mm board envelope** with **2 × 18 header holes on 2.54 mm pitch** (14 Atlas user units per millimeter). With the micro-USB port at the **left** and viewing the populated front, row **J3** is at the top, J2 at the bottom. Source labels are kept at each of the **36 individually addressable connector contacts**, including separate physical contacts for repeated GND, 3V3 and Vext, with only proven internal nets merged.

**Important mechanical uncertainty:** The vendor dimension drawing establishes overall length, width, and hole-to-hole pitch but does not dimension the *edge offsets* of the first/last holes. The drawing centers the 18-hole span in the 50.2 mm board width (3.51 mm at either end), and places rows 1.27 mm from the board's long edges. **Those offsets are design assumptions**, not drill coordinates. The illustrated OLED, buttons, USB, board texture and antenna connector have *approximate decorative positions*. Do not use this illustration for fabrication or mounting-hole drilling.

**Important electrical uncertainty:** Only the registered header names and documented on-board use are represented. Pins shared with the LoRa transceiver (GPIO5, 14, 18, 19, 26, 27, 34, 35), display (GPIO4, 15, 16), boot strapping, and Vext control (GPIO21) must not be treated as freely available external pins. The board is 3.3 V logic: input-only pins (GPIO34-39) and USB/5V power need special care.

## 2. Primary sources

1. [HackerBoxes product listing](https://hackerboxes.com/products/hackerbox-0066-radio-star), kit contents and frequency.
2. [Official HackerBox 0066 build guide](https://www.instructables.com/HackerBox-0066-Radio-Star/), reference for the actual project sequence.
3. [Heltec WiFi LoRa 32 V2 manual](https://s.heltec.cn/download/Manual%20Old/WiFi%20Lora32Manual.pdf), page 6 **Pin Definition** (source header order, voltage and on-board GPIO associations), and [alternate vendor manual copy](https://www.rigpix.com/rfboards/heltec_v2_manual.pdf), page 13 **Physical dimensions** (50.2 × 25.5 mm, 2.54 × 17 mm span). Pinout diagrams and mechanical measurements were consulted; no vendor illustration was copied.
4. [Heltec hardware revision log](https://docs.heltec.org/en/node/esp32/wifi_lora_32/hardware_update_log.html): V2.1 changed the RF switch and battery measurement pin from V2.

## 3. Remaining work before calling this a build-ready Radio Star project

- Confirm whether the physical kit board is V2.0 or V2.1, and whether it is the 868–915 MHz variant. A photograph of its revision marking and hardware is needed to establish its exact identity.
- Research the official **FM radio receiver** circuit board, soldering placements and speaker connection and reconstruct them without inventing details.
- Derive the **915 MHz quarter-wave ground-plane antenna** dimensions, then check the exact kit instructions and supplied connector before presenting a cut list; ideal free-space quarter wavelength is approximately 81.9 mm, not automatically the correct physical trim length.
- Design and verify actual physical jumper holes and external circuit paths, produce assembly stages, and exercise the editor in real iPhone Safari.
- Provide a complete portable project with the authoritative sources, firmware and evidence. The one-tap URL is presently limited to roughly 12 kilobytes of diagram JSON and does not transmit photographs or firmware.

This is intended as reusable infrastructure: the header vector can be selected, connected, inspected, validated, exported and shared for other Heltec V2 projects as well as HackerBox 0066.
