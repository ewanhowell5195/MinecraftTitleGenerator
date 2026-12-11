import { stretched } from "../lib/geometry/stretch.js"
import { hasMarks } from "../lib/font/stretchMarks.js"
import { layerShade } from "../lib/font/flatSheet.js"
import { lineLayout } from "../lib/geometry/layout.js"
import { parsedSheet } from "../lib/font/editor/sheet.js"
import { fontAlternates } from "../lib/font/alternates.js"
import { alternatesOf } from "../lib/font/editor/alternates.js"

const METRICS = ["spaceWidth", "terminatorSpace", "terminatorSpaceWidth", "forcedTerminators", "border", "characterSpacing"]
let unkerned = null

function editorAlternates(font, glyphs, kerning = {}) {
  return fontAlternates({ multicase: font.letterCase === "both", alternates: alternatesOf(font).map(alternate => ({ name: alternate.name, char: alternate.char, glyph: alternate.key, default: alternate.default })) }, glyphs, kerning)
}

export function unkernedFont(font) {
  const { glyphs, capHeight, layers } = parsedSheet(font)
  const multicase = font.letterCase === "both"
  if (unkerned?.glyphs !== glyphs || unkerned.listed !== font.alternates || METRICS.some(key => unkerned[key] !== font[key])) unkerned = { glyphs, capHeight, layers, multicase, listed: font.alternates, alternates: editorAlternates(font, glyphs).alternates, ...Object.fromEntries(METRICS.map(key => [key, font[key]])) }
  return unkerned
}

export function previewFont(font) {
  const parsed = unkernedFont(font)
  return { ...parsed, kerning: editorAlternates(font, parsed.glyphs, font.kerning).kerning }
}

export function drawText(canvas, parsed, text, { maxWidth, maxHeight, maxScale = 8, terminators = false, raw = false, stretch = 1, alternates = {} }) {
  const grow = Math.round((stretch - 1) * parsed.capHeight)
  const marked = hasMarks(parsed)
  const placed = lineLayout(parsed, [{ text, space: false, alternates, type: "top" }], { spacing: parsed.characterSpacing, terminators, raw }).map(item => grow && item.glyph.mask ? { ...item, glyph: stretched(item.glyph, item.glyph.char, [], grow, marked) } : item)
  const ctx = canvas.getContext("2d")
  const border = parsed.border
  if (!placed.length) {
    canvas.width = 1
    canvas.height = 1
    return false
  }
  const left = Math.min(...placed.map(item => item.x)) - border
  const right = Math.max(...placed.map(item => item.x + item.glyph.width)) + border
  const top = Math.max(parsed.capHeight, ...placed.map(item => item.glyph.top)) + border
  const bottom = Math.min(0, ...placed.map(item => item.glyph.bottom)) - border
  const width = right - left
  const height = top - bottom
  const scale = Math.min(maxScale, maxWidth / width, maxHeight / height)
  const pixel = Math.max(1, Math.ceil(scale * (devicePixelRatio || 1)))
  canvas.width = width * pixel
  canvas.height = height * pixel
  canvas.style.width = `${width * scale}px`
  canvas.style.height = `${height * scale}px`
  ctx.setTransform(pixel, 0, 0, pixel, 0, 0)
  function paint(spread, colourOf) {
    for (let depth = (parsed.layers?.length ?? 1) - 1; depth >= 0; depth--) {
      for (const { glyph, x } of placed) {
        const originX = x - left
        const originY = top - glyph.top
        for (let row = 0; row < glyph.height; row++) {
          for (let column = 0; column < glyph.width; column++) {
            const at = (glyph.height - 1 - row) * glyph.width + column
            if (!glyph.mask[at] || (glyph.depths?.[at] ?? 0) !== depth) continue
            ctx.fillStyle = colourOf(depth)
            ctx.fillRect(originX + column - spread, originY + row - spread, 1 + spread * 2, 1 + spread * 2)
          }
        }
      }
    }
  }
  paint(border, () => "#000")
  paint(0, depth => {
    const value = Math.round(255 * layerShade(parsed.layers, depth))
    return `rgb(${value}, ${value}, ${value})`
  })
  return true
}
