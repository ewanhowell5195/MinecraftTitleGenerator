import { pixelsOf } from "../texture/canvas.js"
import { defaultBorder } from "../settings/defaults.js"
import { titleCase } from "../core/names.js"
import { platform } from "../core/platform.js"
import { parseMask } from "./sheetParse.js"
import { FONTS_FOLDER, flattenFonts, fontFolder, fullOrder, orderOf } from "./catalog.js"
import { fontAlternates } from "./alternates.js"

export function loadImage(src) {
  return platform.loadImage(src)
}

const META = ["authors", "description", "multicase", "strips", "height", "depth", "border", "characterSpacing", "spaceWidth", "terminatorSpace", "terminatorSpaceWidth", "forcedTerminators", "autoBorder", "flat", "overlay", "allFaces", "layerDepth", "mesh", "outlines"]

export async function loadFontList() {
  const response = await platform.fetch(`${FONTS_FOLDER}/fonts.json`)
  if (!response.ok) throw new Error(`failed to load ${FONTS_FOLDER}/fonts.json`)
  return flattenFonts(await response.json()).map(data => ({ ...data, name: data.name ?? titleCase(data.id) }))
}

function meta(data) {
  return Object.fromEntries(META.filter(key => data[key] !== undefined).map(key => [key, data[key]]))
}

const loaded = new Map()

export function forgetFont(id) {
  loaded.delete(id)
}

export function loadFont(data) {
  const key = data.folder ? `${data.id} ${data.folder}` : data.id
  if (!loaded.has(key)) {
    loaded.set(key, readFont(data).catch(err => {
      loaded.delete(key)
      throw err
    }))
  }
  return loaded.get(key)
}

async function readFont(data) {
  const folder = fontFolder(data)
  const image = await loadImage(`${folder}/font.png`)
  const pixels = pixelsOf(image)
  const { glyphs, list: cells, capHeight, layers } = parseMask(pixels, image.width, image.height, fullOrder(data), defaultBorder("top", data))
  const { alternates, kerning } = fontAlternates(data, glyphs, data.kerning)
  return {
    layers,
    height: capHeight + defaultBorder("top", data) * 2,
    ...meta(data),
    id: data.id,
    name: data.name,
    variant: data.variant,
    folder,
    sheetFolder: folder,
    order: orderOf(data),
    kerning,
    capHeight,
    glyphs,
    alternates,
    cells
  }
}
