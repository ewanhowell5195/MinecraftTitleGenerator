import { DEFAULT_ORDER } from "./order.js"
import { withDefaultStrips } from "./strips.js"
import { kerningPairs } from "./kerning.js"
import { alternateOrder } from "./alternates.js"

export const FONTS_FOLDER = "fonts"

export function orderOf(data) {
  return data.order ?? DEFAULT_ORDER
}

export function fullOrder(data) {
  return orderOf(data) + alternateOrder(data)
}

export function fontFolder(data) {
  if (data.folder) return data.folder
  return data.variant ? `${FONTS_FOLDER}/${data.variant}/variants/${data.id}` : `${FONTS_FOLDER}/${data.id}`
}

export function linkText(text, id, list) {
  const font = list.find(entry => entry.id === id)
  return font?.multicase ? text : text.toLowerCase()
}

export function stripsOf(data) {
  return withDefaultStrips(data.strips)
}

export function fullName(entry, fonts) {
  const parent = entry.variant && fonts.find(item => item.id === entry.variant)
  return parent ? `${parent.name}: ${entry.name}` : entry.name
}

function withPairs(entry) {
  return entry.kerning === undefined ? entry : { ...entry, kerning: kerningPairs(entry.kerning, entry.id) }
}

export function flattenFonts(list) {
  return list.flatMap(({ variants, ...entry }) => [withPairs(entry)].concat((variants ?? []).map(variant => withPairs({ ...variant, variant: entry.id }))))
}
