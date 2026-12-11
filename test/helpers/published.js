import { publishedFonts, readMask } from "../../generator/fonts.js"

export const fonts = publishedFonts()
export const sheets = fonts
const masks = new Map()

export function maskOf(entry) {
  if (!masks.has(entry.id)) masks.set(entry.id, readMask(entry))
  return masks.get(entry.id)
}
