import { authorList } from "#lib/core/authors.js"
import { groupedKerning } from "#lib/font/kerning.js"
import { parseMask } from "#lib/font/sheetParse.js"
import { automaticPreview, charactersOf } from "#lib/font/editor/characters.js"
import { exportJson, savedJson } from "#lib/font/editor/export.js"
import { glyphOf, isBlank } from "#lib/font/editor/glyph.js"
import { LINE_TYPES, savedAlternates } from "#lib/font/editor/alternates.js"
import { fontFromFiles, parseFontJson } from "#lib/font/editor/import.js"
import { autoStretch, parsedSheet } from "#lib/font/editor/sheet.js"
import { DEFAULT_ORDER } from "#lib/font/order.js"
import { defaultBorder, defaultDepth } from "#lib/settings/defaults.js"
import { flatLayers, independentLayers, layerRange, layerSlices } from "#lib/font/flatSheet.js"
import { SHEET_MAX_WIDTH, drawSheet, sheetLayout } from "#lib/font/sheet.js"
import { pngSize } from "../submissions.js"
import { decodePng, encodePng } from "#lib/core/png.js"

export const FONT_LIMITS = { capHeight: [8, 128], characters: 400 }
export const HOLDING_FOLDER = "submissions/fonts"

const read = new WeakMap()

const TEXT_FIELDS = ["id", "name", "description", "basedOn", "order", "preview"]
const NUMBER_FIELDS = ["spaceWidth", "depth", "border", "characterSpacing", "terminatorSpaceWidth"]
const FLAG_FIELDS = ["multicase", "terminatorSpace", "forcedTerminators", "autoBorder", "flat", "overlay", "allFaces"]
const EDITOR_NUMBERS = ["height", "width", "grid", "density"]

export function holdingPath(id) {
  return `${HOLDING_FOLDER}/${id}.json`
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function picked(source, keys, type) {
  return Object.fromEntries(keys.filter(key => typeof source[key] === type && (type !== "number" || Number.isFinite(source[key]))).map(key => [key, source[key]]))
}

function stripField(item) {
  if (typeof item === "string") return item.trim()
  if (!isRecord(item) || typeof item.id !== "string") return null
  const layer = Number.isInteger(item.layer) && item.layer > 0 ? { layer: item.layer } : {}
  const skip = Array.isArray(item.skip) && item.skip.length && item.skip.every(id => typeof id === "string") ? { skip: item.skip.map(id => id.trim()) } : {}
  return layer.layer || skip.skip ? { id: item.id.trim(), ...layer, ...skip } : item.id.trim()
}

function cleanKerning(kerning) {
  return Object.fromEntries(Object.entries(kerning).filter(([amount, pairs]) => Number.isFinite(Number(amount)) && Array.isArray(pairs)).map(([amount, pairs]) => [amount, pairs.filter(pair => typeof pair === "string")]))
}

function alternateField(item) {
  if (!isRecord(item) || typeof item.name !== "string" || typeof item.char !== "string") return null
  const lines = Array.isArray(item.default) ? item.default.filter(type => LINE_TYPES.some(line => line.id === type)) : []
  return { name: item.name.trim(), char: item.char, ...(typeof item.glyph === "string" && { glyph: item.glyph }), ...(lines.length && { default: lines }), ...(isRecord(item.kerning) && { kerning: cleanKerning(item.kerning) }) }
}

function trimmedText(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, key === "order" ? value : value.trim()]))
}

export function fontJsonFields(entry) {
  if (!isRecord(entry)) return entry
  const clean = { ...trimmedText(picked(entry, TEXT_FIELDS, "string")), ...picked(entry, NUMBER_FIELDS, "number"), ...picked(entry, FLAG_FIELDS, "boolean") }
  const authors = authorList(entry.authors ?? entry.author)
  if (authors.length) clean.authors = authors
  if (Array.isArray(entry.strips)) clean.strips = entry.strips.map(stripField).filter(Boolean)
  if (entry.allFaces === "fade") clean.allFaces = "fade"
  if (isRecord(entry.kerning)) clean.kerning = cleanKerning(entry.kerning)
  if (Array.isArray(entry.alternates)) clean.alternates = entry.alternates.map(alternateField).filter(Boolean)
  if (entry.layerDepth === "independent") clean.layerDepth = "independent"
  if (isRecord(entry.editor)) clean.editor = { ...picked(entry.editor, EDITOR_NUMBERS, "number"), ...picked(entry.editor, ["letterCase", "texture", "omitted"], "string"), ...picked(entry.editor, ["requireCharacters"], "boolean") }
  return clean
}

function sheetBytes(url) {
  const match = typeof url === "string" && url.match(/^data:image\/png;base64,(.*)$/s)
  if (!match) throw new Error("This JSON has no font sheet in it. Download the JSON from the font editor.")
  return Uint8Array.from(atob(match[1]), char => char.charCodeAt(0))
}

function readFont(bytes) {
  let fields
  let json
  try {
    fields = fontJsonFields(JSON.parse(new TextDecoder().decode(bytes)))
    json = parseFontJson(JSON.stringify(fields))
  } catch (err) {
    throw new Error(`This isn't a font editor JSON file: ${err.message}.`)
  }
  const png = sheetBytes(json.editor?.texture)
  const size = pngSize(png)
  if (!size) throw new Error("The font sheet inside this JSON can't be read: it isn't a PNG.")
  if (size.width > SHEET_MAX_WIDTH * 2 || size.height > 4096) throw new Error(`The font sheet inside this JSON is ${size.width}x${size.height}, which is too big for a font.`)
  let sheet
  try {
    sheet = decodePng(png)
  } catch (err) {
    throw new Error(`The font sheet inside this JSON can't be read: ${err.message}.`)
  }
  try {
    return { fields, json, font: fontFromFiles({ sheet, json }) }
  } catch (err) {
    throw new Error(`The font sheet inside this JSON can't be read: ${err.message}.`)
  }
}

export function submittedFont(bytes) {
  if (!read.has(bytes)) {
    try {
      read.set(bytes, readFont(bytes))
    } catch (err) {
      read.set(bytes, err)
    }
  }
  const result = read.get(bytes)
  if (result instanceof Error) throw result
  return result
}

function withMarks(font) {
  const unmarked = charactersOf(font).filter(char => !glyphOf(font, char).stretch.length)
  return unmarked.length ? autoStretch(font, unmarked) : font
}

export function drawnCells(font) {
  const { list, capHeight, layers } = parsedSheet(font, 0)
  return { cells: list.filter(cell => cell.width), capHeight, layers }
}


function ownKerning(font, drawn) {
  return Object.fromEntries(Object.entries(font.kerning).filter(([pair, amount]) => amount && Array.from(pair).every(char => drawn.includes(char))))
}

function exported(font) {
  const { id, name, authors, editor, ...entry } = exportJson(font, "")
  return entry
}

function sheetUrl(sheet) {
  const bytes = encodePng(sheet)
  let text = ""
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return `data:image/png;base64,${btoa(text)}`
}

export function storedFont(bytes) {
  const { fields, font } = submittedFont(bytes)
  if (!Object.values(font.glyphs).some(isBlank)) return fields
  const { order, alternates, editor: { canvas, ...editor } } = savedJson(font, sheetUrl)
  const { order: before, alternates: listed, ...kept } = fields
  return { ...kept, ...(order !== undefined && { order }), ...(alternates && { alternates }), editor }
}

export function ownFont(font, parentId = null) {
  const { cells, capHeight, layers } = drawnCells(withMarks(font))
  const drawn = cells.map(cell => cell.char)
  const { order, kerning, alternates, ...settings } = exported(font)
  if (settings.basedOn === parentId) delete settings.basedOn
  const saved = savedAlternates(font, drawn, ownKerning(font, drawn))
  const entry = { ...settings }
  if (saved.order.join("") !== DEFAULT_ORDER) entry.order = saved.order.join("")
  const preview = entry.preview ?? automaticPreview(saved.order)
  if (preview) entry.preview = preview
  if (Object.keys(saved.kerning).length) entry.kerning = groupedKerning(saved.kerning)
  if (saved.alternates) entry.alternates = saved.alternates
  entry.editor = { width: font.width, grid: font.grid, ...(font.density > 1 && { density: font.density }) }
  const sheet = drawSheet(cells, capHeight, { keepRows: true, layers })
  const parsed = parseMask(sheet.data, sheet.width, sheet.height, drawn.join(""), defaultBorder("top", entry))
  return { cells, capHeight, entry, sheet, published: parsed.list, layers: parsed.layers, template: fontTemplate(parsed.list, capHeight, defaultDepth(entry), parsed.layers, independentLayers(entry)) }
}

function fontTemplate(cells, capHeight, depth, layers = null, independent = false) {
  let width = 0
  let height = 0
  for (const [glyph, at] of sheetLayout(cells, capHeight, depth)) {
    width = Math.max(width, at.x + glyph.width)
    height = Math.max(height, at.down + depth)
  }
  const top = Math.max(capHeight, ...cells.map(cell => cell.top))
  const bottom = Math.min(0, ...cells.map(cell => cell.bottom))
  if (!layers) return { width, height, rows: depth * 2 + top - bottom }
  const flat = flatLayers(cells, capHeight, depth, layers, 1, false, independent)
  return { width: flat.width, height: flat.height, rows: layerSlices(layers, depth, independent).reduce((sum, slice, layer) => sum + slice.rows * 2 + layerRange(cells, layer, independent).top - layerRange(cells, layer, independent).bottom, 0) }
}

export function finalEntry(skeleton, derived) {
  const { id, name, authors, ...rest } = skeleton
  return { id, ...(name !== undefined && { name }), authors, ...rest, ...derived }
}
