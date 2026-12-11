import { CREEPER, DEFAULT_ORDER } from "./order.js"
import { kerningPairs } from "./kerning.js"

const FIRST_KEY = 0xF0000
const LAST_KEY = 0xFFFFD

export const CREEPER_NAME = "Creeper A"

export function alternateKey(index) {
  return String.fromCodePoint(FIRST_KEY + index)
}

export function isAlternateKey(char) {
  const code = char.codePointAt(0)
  return code >= FIRST_KEY && code <= LAST_KEY
}

function alternateList(data) {
  if (data.alternates) return data.alternates
  return Array.from(data.order ?? DEFAULT_ORDER).includes(CREEPER) ? [{ name: CREEPER_NAME, char: "A", glyph: CREEPER, default: ["top"] }] : []
}

export function alternateEntries(data) {
  let next = 0
  return alternateList(data).map(alternate => ({ ...alternate, key: alternate.glyph ?? alternateKey(next++) }))
}

export function alternateOrder(data) {
  return alternateEntries(data).filter(alternate => !alternate.glyph).map(alternate => alternate.key).join("")
}

function alternateKerning(kerning, alternates) {
  const unslotted = alternates.filter(alternate => isAlternateKey(alternate.key))
  const forms = char => [char].concat(unslotted.filter(alternate => alternate.char === char).map(alternate => alternate.key))
  const merged = { ...kerning }
  for (const [pair, amount] of Object.entries(kerning)) {
    const [first, second] = Array.from(pair)
    for (const left of forms(first)) for (const right of forms(second)) merged[left + right] ??= amount
  }
  for (const alternate of alternates) {
    const own = char => char === alternate.char ? [alternate.key] : forms(char)
    for (const [pair, amount] of Object.entries(alternate.kerning)) {
      const [first, second] = Array.from(pair)
      for (const left of own(first)) for (const right of own(second)) merged[left + right] = amount
    }
  }
  return merged
}

export function fontAlternates(data, glyphs, kerning = {}) {
  const found = alternateEntries(data).filter(alternate => glyphs[alternate.key] && glyphs[alternate.key].width !== 0).map(alternate => ({
    name: alternate.name,
    char: data.multicase ? alternate.char : alternate.char.toLowerCase(),
    key: alternate.key,
    default: alternate.default ?? [],
    kerning: kerningPairs(alternate.kerning ?? {}, `${data.id}'s ${alternate.name}`)
  }))
  return { alternates: found.map(({ kerning, ...alternate }) => alternate), kerning: found.length ? alternateKerning(kerning, found) : kerning }
}

export function alternateOn(alternate, chosen, type) {
  return chosen?.[alternate.name] ?? alternate.default.includes(type)
}

export function shownChar(font, key) {
  const char = String.fromCodePoint(key.codePointAt(0))
  return isAlternateKey(char) ? (font.alternates?.find(alternate => alternate.key === char)?.char ?? char) + key.slice(char.length) : key
}
