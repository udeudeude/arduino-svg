# Circuit Atlas firmware: board-compiled Uno and Nano sketches

Circuit Atlas derives sketch pin roles from the **registered electrical netlist**, not from visual proximity or component labels. It supports recognized Arduino Uno (including the populated Uno Rev3 artwork) and classic Arduino Nano LED/resistor/button circuits only. Other controllers, unfamiliar electrical topologies, and unmatched physical pin assignments are **refused** rather than guessed.

## Commands

Install the official [Arduino command-line tool](https://docs.arduino.cc/arduino-cli/installation/) and the AVR core before requesting compilation:

```sh
arduino-cli core update-index
arduino-cli core install arduino:avr@1.8.6
node tools/sketch.mjs examples/led-circuit.json --compile --output /tmp/CircuitAtlas.ino
node tools/sketch.mjs examples/led-circuit.json --check /tmp/CircuitAtlas.ino --compile
```

`--compile` invokes **real Arduino AVR compilation**, rather than the earlier C++ API-stub syntax check. For an Uno electrical model it chooses `arduino:avr:uno`; for a classic Nano it chooses `arduino:avr:nano`. Generated source is compiled *before* the optional output file is written. An unavailable compiler, missing core, rejected circuit, failed source pin audit, or compilation failure produces a nonzero exit and does not write the generated file. The JSON result includes the board, compiler outcome, and bounded diagnostics. Without `--compile`, existing generation and static checking remain unchanged.

Continuous integration compiles two different complete generated circuits on official Uno and classic Nano AVR definitions, then compiles each checked output again. It also tests a stub compiler that deliberately fails, verifies that old files survive, and confirms a failed pin audit cannot reach the compiler. The AVR core is pinned to 1.8.6; the command-line tool is pinned to 1.5.1.

## Limits

A successful compilation proves the source builds for the selected board definition. It **does not** confirm polarity, current limits, supply voltage, resistor suitability, physical leads, kit revision, or actual on-board behavior. No sketch is uploaded to physical hardware. D0/D1 are excluded from generated circuits; each recognized digital pin has exactly one inferred role, and unsupported circuit structures are refused.

Only recognized Uno/Nano circuits can use this path. HackerBox 0066 FM radio and Heltec LoRa 32 hardware have different controllers and incomplete verified wiring; do **not** compile AVR examples as their firmware.

Primary references: [Arduino CLI compile documentation](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_compile), [Arduino core install documentation](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_core_install), and the [official Arduino setup action](https://github.com/arduino/setup-arduino-cli).
