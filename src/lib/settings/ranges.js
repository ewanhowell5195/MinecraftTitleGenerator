import { wordKey } from "./defaults.js"
import { TRANSFORM_LIMITS } from "./settings.js"
import { LAYERS } from "./textureDefaults.js"
import { GENERATED_EDGE_OVERLAYS, GENERATED_SETTINGS, withGenerated } from "../texture/overlays/settings.js"

// the typed limits of every slider in src/lib/panels, checked against them by test/lib/ranges.test.js
export const RANGES = {
  rowSpacing: [-64, 64],
  curveAngle: [0, 90],
  curveHeight: [0, 50],
  spacing: [-32, 64],
  spaceWidth: [0, Infinity],
  terminatorSpace: [0, Infinity],
  tileableScale: [0.25, 8],
  tileableXOffset: [0, Infinity],
  tileableYOffset: [0, Infinity],
  hue: [0, 359],
  saturation: [0, 200],
  brightness: [0, 200],
  contrast: [0, 200],
  colourOpacity: [0, 100],
  edgeBrightness: [0, 100],
  outerFade: [-100, 100],
  outerFadeOpacity: [0, 100],
  internalBrightness: [0, 100],
  internalFade: [-100, 100],
  internalFadeOpacity: [0, 100],
  sideBrightness: [0, 100],
  sideFade: [-100, 100],
  sideFadeOpacity: [0, 100],
  depth: [-80, 80],
  border: [0, 8],
  arcTop: [-100, 100],
  arcBottom: [-100, 100],
  arcMove: [-100, 100],
  arcCentre: [0, 100],
  twistRibbon: [-180, 180],
  twistRibbonCentre: [0, 100],
  twistDoor: [-180, 180],
  twistDoorCentre: [0, 100],
  twistDoorDepth: [-100, 200],
  twistFan: [-180, 180],
  twistFanCentre: [0, 100],
  twistFanHeight: [-100, 200]
}

export const TURNS = {
  gradientAngle: [0, 360],
  rotationX: TRANSFORM_LIMITS.rotation,
  rotationY: TRANSFORM_LIMITS.rotation,
  rotationZ: TRANSFORM_LIMITS.rotation
}

function withWords(ranges) {
  const map = new Map(Object.entries(ranges))
  for (const [key, range] of Array.from(map)) map.set(wordKey(key), range)
  return map
}

let limits = null
let turns = null

function valueLimits() {
  limits ??= withWords(RANGES)
  return limits
}

function turnLimits() {
  turns ??= withWords(TURNS)
  return turns
}

const OPACITY = [0, 100]

function overlayLimits(list, layer) {
  const kind = (list === "edgeOverlays" ? GENERATED_EDGE_OVERLAYS : withGenerated({}))[layer.overlay]?.generated
  const settings = kind ? GENERATED_SETTINGS[kind].filter(item => !item.options) : []
  return new Map([["opacity", OPACITY]].concat(settings.map(item => [item.key, [item.min, item.max]])))
}

function eachOutside(values, ranges, found) {
  for (const [key, [min, max]] of ranges) {
    const value = values[key]
    if (typeof value === "number" && (value < min || value > max)) found(values, key, min, max)
  }
}

function turnInside(values) {
  for (const [key, [min, max]] of turnLimits()) {
    const value = values[key]
    if (typeof value === "number" && (value < min || value > max)) values[key] = min + ((value - min) % (max - min) + (max - min)) % (max - min)
  }
}

function visit(values, found) {
  eachOutside(values, valueLimits(), found)
  for (const list of LAYERS) {
    if (Array.isArray(values[list])) for (const layer of values[list]) eachOutside(layer, overlayLimits(list, layer), found)
  }
  if (Array.isArray(values.layerSettings)) for (const layer of values.layerSettings) visit(layer, found)
}

export function outsideRange(values) {
  let outside = null
  visit(values, (holder, key) => (outside ??= key))
  return outside
}

export function clampRanges(values) {
  turnInside(values)
  for (const layer of values.layerSettings ?? []) turnInside(layer)
  visit(values, (holder, key, min, max) => (holder[key] = Math.min(max, Math.max(min, holder[key]))))
  return values
}
