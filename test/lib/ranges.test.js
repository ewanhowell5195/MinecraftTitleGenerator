import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { SECTION_PANELS } from "#lib/panels/sections.js"
import { OVERLAY_CONTROLS } from "#lib/panels/overlayControls.js"
import { TYPES, typeDefaults } from "#lib/settings/defaults.js"
import { RANGES, clampRanges, outsideRange } from "#lib/settings/ranges.js"
import { shareableTitle } from "#lib/link/titleFacts.js"
import { encodeTitle } from "#lib/link/linkformat.js"
import { titleValues } from "#lib/link/titleLines.js"
import { FILE_VERSION } from "#lib/settings/upgrades.js"

function sliders(controls, found = []) {
  if (!Array.isArray(controls)) return found
  for (const control of controls) {
    if (control.type === "slider" && control.key) found.push(control)
    sliders(control.controls, found)
  }
  return found
}

function typedBound(control, side) {
  const typed = side === "min" ? control.typedMin : control.typedMax
  const bound = typed === undefined ? control[side] : typed
  return typeof bound === "number" ? bound : side === "min" ? -Infinity : Infinity
}

const SLIDERS = Object.values(SECTION_PANELS).flat().flatMap(panel => sliders(panel.controls))

describe("setting ranges", () => {
  test("match the typed limits of every editor slider", () => {
    for (const control of SLIDERS) {
      const range = [typedBound(control, "min"), typedBound(control, "max")]
      if (range[0] === -Infinity && range[1] === Infinity) assert.ok(!(control.key in RANGES), control.key)
      else assert.deepEqual(RANGES[control.key], range, control.key)
    }
    assert.deepEqual(Object.keys(RANGES).filter(key => !SLIDERS.some(control => control.key === key)), [])
  })

  test("overlay opacity matches its slider", () => {
    const opacity = OVERLAY_CONTROLS.find(control => control.id === "opacity")
    assert.deepEqual([opacity.min, opacity.max], [0, 100])
  })

  test("every type's defaults are inside them", () => {
    for (const type of Object.keys(TYPES)) assert.equal(outsideRange(typeDefaults(type)), null, type)
  })

  test("clamp line, word, layer and overlay values", () => {
    const values = clampRanges({ depth: 300, wordArcTop: -500, scaleX: -1, wordScaleY: 7.29, translateX: 900, layerSettings: [{ hue: 400 }], overlays: [{ overlay: "cracked_edges", opacity: 3000, amount: 0 }] })
    assert.deepEqual(values, { depth: 110, wordArcTop: -100, scaleX: -1, wordScaleY: 7.29, translateX: 900, layerSettings: [{ hue: 359 }], overlays: [{ overlay: "cracked_edges", opacity: 100, amount: 1 }] })
  })

  test("turn angles back into their range instead of clamping them", () => {
    assert.deepEqual(clampRanges({ gradientAngle: -90, rotationY: 270, wordRotationZ: -540, rotationX: 180 }), { gradientAngle: 270, rotationY: -90, wordRotationZ: -180, rotationX: 180 })
    assert.equal(outsideRange({ gradientAngle: -90, rotationY: 720 }), null)
  })

  test("a loaded title is clamped and a shared one is refused", () => {
    const lines = [{ text: "far", depth: 300 }]
    assert.equal(titleValues({ version: FILE_VERSION, lines })[0][0].depth, 110)
    const { code } = encodeTitle({ version: FILE_VERSION, lines })
    assert.match(shareableTitle(code).problem, /depth setting is outside/)
    assert.equal(shareableTitle(encodeTitle({ version: FILE_VERSION, lines: [{ text: "near", depth: 80 }] }).code).problem, undefined)
  })
})
