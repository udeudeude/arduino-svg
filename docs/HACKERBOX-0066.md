# HackerBox 0066 · Radio Star: editable Circuit Atlas evidence

**Status:** Source-based Heltec WiFi LoRa 32 V2-family connector reference implemented. It is a physical-pin reference, **not** the complete kit build or a verified external circuit. Do not interpret absent wires as instructions.

Open `examples/hackerbox-0066-heltec-v2.json` in Circuit Atlas or pass it to `node tools/share.mjs examples/hackerbox-0066-heltec-v2.json` to generate an editable, one-tap browser link. The CLI first performs the repository's electrical and structural validation.

## FM board identification and conditional assembly protocol (cycle 19)

[Open the mobile-readable SFT-RD66 comparison workbench](../fm-assembly.html) or [view it on GitHub Pages](https://udeudeude.github.io/arduino-svg/fm-assembly.html). The workbench requires four affirmative physical PCB-marking checks *each session* before it reveals a 16-stage, source-attributed assembly sequence. It exports a self-reported comparison/review record, not a safety certificate. It neither modifies the editor project nor adds pins or wiring.

**Do not assume the receiver is an SFT-RD66.** The [HackerBoxes kit listing](https://hackerboxes.com/products/hackerbox-0066-radio-star) establishes TEA5767, 8051-family tuning and the included 4-ohm/3-watt speaker; it does not specify the PCB model. The [ICStation SFT-RD66 manual](https://www.icstation.com/product_document/Download/GY20926-1_User_Manual.pdf) documents *one candidate vendor board*, its bill of materials, 35 installation steps, and 4.5–5.5 V direct-current input **for that board only**. The actual user kit's PCB markings and supplied parts must match before using its order, orientation advice or voltage. The vendor manual itself conflicts on the LED's position (R1 versus D1) and controller identification (STC89C52RC versus AT89S52 on a depicted PCB); the workbench explicitly highlights these and requires human resolution. No board-specific pad coordinates, netlist, solder joint acceptance, energized test or physical iPhone Safari confirmation exists.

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

## 3. Quarter-wave antenna construction workbench (cycle 08)

[**Open the editable 915 MHz antenna workbench**](https://udeudeude.github.io/arduino-svg/antenna.html?f=915&r=4&a=45&extra=5) (also linked as **Antenna** from the main Circuit Atlas toolbar). The workbench has independent mobile/desktop diagrams, actual mathematical dimensions, configurable frequency (300–3000 MHz), number of radials (3–8), droop angle and starting excess, a shareable configuration URL, vector SVG export and JSON construction manifest. Geometry, radial spacing and contact roles are tested across 84 parameter combinations and a real 375px Chromium browser. The SVG does not invent a supplied connector or circuit connection.

Agent automation: `node tools/antenna.mjs --frequency 915 --radials 4 --droop 45 --allowance 5` prints the one-tap configuration link; adding `--format svg --output antenna.svg` exports a self-contained CC0 vector with its complete calculation metadata, and `--format json --output antenna.json` exports the documented contact and geometry manifest. All values go through the same validated design function used by the browser, and the exported vector is an antenna construction drawing, **not** an electrical editor project file.

**Important engineering limits:** For 915 MHz, the exact free-space quarter-wave is `299,792,458 / (4 × 915,000,000) = 0.0819105 m`, or **81.91 mm**. At a selected 45° droop the ideal horizontal radial reach and vertical radial drop are each **57.92 mm**. With the user-chosen 5 mm initial excess, the starting cut is **86.91 mm per conductor** for four radials plus one radiator. These are *calculated design parameters*, not verified HackerBox 0066 cut instructions or final tuned antenna lengths. The kit's precise SMA connector gender, shield solder points, conductor material, actual trim and hardware revision are not verified. Ensure electrical continuity from radiator to center contact and from radials to shield, and **no center-to-shield short**, before connecting the radio. The official guide is linked but its complete text was not independently retrievable, so no invented kit-specific soldering layout is presented.

Source: [HackerBoxes kit listing](https://hackerboxes.com/products/hackerbox-0066-radio-star), [official guide](https://www.instructables.com/HackerBox-0066-Radio-Star/), and [ground-plane antenna construction and tuning guidance](https://wiki.sral.fi/wiki/Quarter_Wave_Ground_Plane_Antenna_Guide.en). The original SVG geometry and explanatory illustrations are CC0 Circuit Atlas contributions; no third-party artwork was copied.

## 4. FM radio receiver: source-bounded workbench (cycle 13)

[**Open the FM receiver reference and inspection checklist**](https://udeudeude.github.io/arduino-svg/radio-star.html). The page provides independently composed phone/desktop original CC0 vector **functional diagrams** for the kit's TEA5767 FM receiver, 8051-family digital tuning controller and **4-ohm, 3-watt speaker**, confirmed by [the official HackerBoxes product listing](https://hackerboxes.com/products/hackerbox-0066-radio-star). It marks an audio amplifier stage as **functionally expected but unverified**, rather than claiming an LM386 or specific connections. The 3-watt figure is the speaker rating, *not* established amplifier output power.

The five-step human checklist prompts inspection of real board markings, supply voltage/polarity, polarized-component orientation, speaker terminals and disconnected short-circuit testing. Selections are stored locally in a separately namespaced record and can be exported as a JSON evidence manifest together with explicit source claims and gaps. A checked item means **the user attested**, not that the browser certified it. The page also exports original SVG.

**Editable agent handoff:** `node tools/radio-star.mjs` produces a one-tap Circuit Atlas link with a reusable original vector diagram, `--format svg` produces an SVG, and `--format json` produces the source and uncertainty manifest. The registered part `hackerbox-0066-fm-functional` deliberately has **zero connector pins**. Its handoff is a real editable project, but it cannot be used to invent real solder pads or electrical wires. `examples/hackerbox-0066-fm-functional.json` preserves that contract for later extension once the board is verified.

**Source boundary:** The [official 0066 build guide](https://www.instructables.com/HackerBox-0066-Radio-Star/) is the authoritative kit reference; current web extraction did not yield its full steps/photos. The [SFT-RD66 assembly manual](https://www.icstation.com/product_document/Download/GY20926-1_User_Manual.pdf) is useful *comparative evidence* that a TEA5767/8051 radio may also use an LM386 and a 76 × 68 mm PCB, but it **does not prove** the kit supplies that model, any of its parts, its pad locations, or its voltage. We did not copy its photos or diagrams. A verified physical and electrical kit-specific FM receiver remains open.

## 5. Remaining work before calling this a build-ready Radio Star project

- Confirm whether the physical kit board is V2.0 or V2.1, and whether it is the 868–915 MHz variant. A photograph of its revision marking and hardware is needed to establish its exact identity.
- **FM functional workbench implemented**, but the kit-specific PCB, soldering placements, power specification, precise amplifier and speaker connections remain unverified; reconstruct these only from the actual board and official guide.
- **Antenna geometry delivered:** editable frequency/radial/droop model and original dimensioned drawing. Still need complete official kit instructions, connector and conductor measurements, and measured tuning before asserting a final cut list.
- Design and verify actual physical jumper holes and external circuit paths, produce assembly stages, and exercise the editor in real iPhone Safari.
- Provide a complete portable project with the authoritative sources, firmware and evidence. The one-tap URL is presently limited to roughly 12 kilobytes of diagram JSON and does not transmit photographs or firmware.

This is intended as reusable infrastructure: the header vector can be selected, connected, inspected, validated, exported and shared for other Heltec V2 projects as well as HackerBox 0066.
