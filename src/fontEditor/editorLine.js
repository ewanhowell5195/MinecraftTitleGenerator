import { computed, shallowRef, toRaw, watch } from "vue"
import { forgetFolder } from "../lib/texture/assets.js"
import { defaultBorder, defaultDepth, defaultSpacing, fontFaces } from "../lib/settings/defaults.js"
import { fontFolder } from "../lib/font/catalog.js"
import { forgetFont } from "../lib/font/font.js"
import { kerningPairs } from "../lib/font/kerning.js"
import { exportJson, flatTexture } from "../lib/font/editor/export.js"
import { buildSheet } from "../lib/font/editor/sheet.js"
import { forgetFiles, pngUrl, serveFile } from "../lib/core/virtualFiles.js"

const served = new Map()
let count = 0

function forget(id) {
  const folder = fontFolder({ id })
  forgetFont(id)
  forgetFolder(folder)
  forgetFiles(folder)
}

function servedFont(slot, font, strip) {
  const key = JSON.stringify(strip)
  const current = served.get(slot)
  if (current && current.font === font && current.key === key) return current.entry
  if (current) forget(current.entry.id)
  const id = `editor-preview-${++count}`
  const folder = fontFolder({ id })
  const { editor, strips, ...entry } = { ...exportJson(font, ""), id, name: font.name || "My Font" }
  entry.kerning = kerningPairs(entry.kerning, id)
  if (strip) entry.strips = [strip]
  serveFile(`${folder}/font.png`, pngUrl(buildSheet(font)))
  serveFile(`${folder}/textures/flat.png`, pngUrl(flatTexture(font)))
  serveFile(`${folder}/textures.json`, { primary: "flat", secondary: "flat", textures: { flat: { border: "#000000" } }, overlays: {} })
  served.set(slot, { font, key, entry })
  return entry
}

export function useServedFont(slot, source) {
  const entry = shallowRef(null)
  let waiting = false

  function show() {
    const next = source()
    const font = next && toRaw(next.font)
    const strip = next?.strip ?? null
    if (!font) {
      entry.value = null
      waiting = false
      return
    }
    const current = served.get(slot)
    if (entry.value && current?.font === font && current.key === JSON.stringify(strip)) {
      waiting = false
      return
    }
    waiting = true
    entry.value = servedFont(slot, font, strip)
  }

  watch(source, () => {
    if (!waiting) show()
  }, { immediate: true })

  return { entry: computed(() => entry.value), settled: show }
}

export function editorLine(entry, text, { terminators = false, stretch = 1, alternates = {}, texture = null, variant = null, layer = null, layers = 1 } = {}) {
  const line = { text, font: entry.id, terminators, alternates, depth: defaultDepth(entry), border: defaultBorder("top", entry), spacing: defaultSpacing("top", entry), ...fontFaces("top", entry) }
  if (stretch !== 1) Object.assign(line, { scaleY: stretch, scaleMarked: true })
  const own = { ...(texture && { texture }), ...(variant && { textureVariant: variant }) }
  if (!layer) Object.assign(line, own)
  if (layer !== null && layers > 1) Object.assign(line, { separateTexture: true, separateOverlays: true, separateColour: true, layerSettings: Array.from({ length: layers - 1 }, (_, index) => index + 1 === layer ? own : {}) })
  return line
}
