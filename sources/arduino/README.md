# Arduino official UNO Rev3 SVG artwork

Original vector: [Arduino docs-content](https://github.com/arduino/docs-content/blob/dab66ecbd6ad52cd742da6c19c5b6330a7f2caae/content/hardware/uno/boards/uno-rev3/image.svg), revision `dab66ecbd6ad52cd742da6c19c5b6330a7f2caae` (22 September 2026).
Artwork license: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); credit Arduino documentation contributors.

Run `node tools/import_arduino.mjs --check` for reproducible, offline verification of the 202 native, editable SVG primitives, 32 added functional CC0 pin labels, and the 32 independent KiCad connector-position comparisons. Run without `--check` to regenerate the registry artwork. No rasterization or external resources.

The 44 historic connector identifiers and eight internal buses remain unchanged so existing diagrams can be reopened. The 32 main shield pads agree with independently sourced KiCad mechanical geometry to within 0.07 Atlas units at 14 units/mm. The 12 auxiliary connector placements are inherited and not independently certified. The SVG is an **illustration**, not a fabrication drawing. Arduino trademark rights are not granted by this license.

The previous Fritzing vector, whose cross-software reuse rights were unresolved, has been removed from the published repository and app.
