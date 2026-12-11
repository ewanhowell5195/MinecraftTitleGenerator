import { CREEPER } from "../order.js"
import { CREEPER_NAME, alternateEntries, alternateKey, isAlternateKey } from "../alternates.js"
import { groupedKerning, kerningPairs } from "../kerning.js"

export const LINE_TYPES = [{ id: "top", label: "Top Text" }, { id: "bottom", label: "Update Text" }, { id: "small", label: "Edition Text" }]
const NOTHING_TO_DRAW = /^[\s\p{M}\p{C}]$/u

function caseOf(char, letterCase) {
  return letterCase === "both" ? char : char.toLowerCase()
}

export function creeperAlternate(letterCase) {
  return { key: CREEPER, name: CREEPER_NAME, char: letterCase === "both" ? "A" : "a", default: ["top"] }
}

export function alternatesOf(font) {
  return font.alternates ?? []
}

export function alternateOf(font, key) {
  return alternatesOf(font).find(alternate => alternate.key === key) ?? null
}

export function isAlternate(font, char) {
  return alternatesOf(font).some(alternate => alternate.key === char)
}

export function hasCreeper(font) {
  return isAlternate(font, CREEPER)
}

export function laterKeys(font) {
  const keys = alternatesOf(font).filter(alternate => alternate.key !== CREEPER).map(alternate => alternate.key)
  return keys.filter(key => !isAlternateKey(key)).concat(keys.filter(isAlternateKey))
}

function freeKey(font) {
  const used = new Set(alternatesOf(font).map(alternate => alternate.key))
  let index = 0
  while (used.has(alternateKey(index))) index++
  return alternateKey(index)
}

export function alternateProblem(font, { name, char }, key = null, inFont = () => true) {
  const chars = Array.from(char.normalize("NFC"))
  if (chars.length !== 1) return "Type the one character this is another version of."
  if (NOTHING_TO_DRAW.test(chars[0])) return "That character has nothing to draw."
  if (!inFont(caseOf(chars[0], font.letterCase))) return "Add that character to the font first."
  if (!name.trim()) return "Give it a name."
  if (alternatesOf(font).some(alternate => alternate.key !== key && alternate.name.toLowerCase() === name.trim().toLowerCase())) return "Another alternate already has that name."
  return null
}

export function addAlternate(font, { name, char, default: lines = [] }) {
  const key = freeKey(font)
  const alternate = { key, name: name.trim(), char: caseOf(char.normalize("NFC"), font.letterCase), default: lines }
  return { font: { ...font, alternates: alternatesOf(font).concat(alternate) }, key }
}

export function addCreeper(font) {
  return hasCreeper(font) ? font : { ...font, alternates: [creeperAlternate(font.letterCase)].concat(alternatesOf(font)) }
}

export function changeAlternate(font, key, changes) {
  const tidy = { ...changes, ...(changes.name !== undefined && { name: changes.name.trim() }), ...(changes.char !== undefined && { char: caseOf(changes.char.normalize("NFC"), font.letterCase) }) }
  return { ...font, alternates: alternatesOf(font).map(alternate => alternate.key === key ? { ...alternate, ...tidy } : alternate) }
}

export function removeAlternate(font, key) {
  const kept = map => map && Object.fromEntries(Object.entries(map).filter(([pair]) => !Array.from(pair).includes(key)))
  const next = { ...font, alternates: alternatesOf(font).filter(alternate => alternate.key !== key), extras: (font.extras ?? []).filter(char => char !== key), glyphs: kept(font.glyphs), kerning: kept(font.kerning) }
  if (font.imported) next.imported = kept(font.imported)
  if (font.hidden) next.hidden = { ...font.hidden, glyphs: kept(font.hidden.glyphs), kerning: kept(font.hidden.kerning) }
  return next
}

export function casedAlternates(alternates, letterCase) {
  return alternates.map(alternate => ({ ...alternate, char: letterCase === "both" ? alternate.char.toUpperCase() : alternate.char.toLowerCase() }))
}

export function loadedAlternates(data, glyphs, letterCase) {
  const found = alternateEntries(data).filter(alternate => !glyphs || glyphs[alternate.key])
  const kerning = {}
  const alternates = found.map(alternate => {
    const char = caseOf(alternate.char, letterCase)
    for (const [pair, amount] of Object.entries(kerningPairs(alternate.kerning ?? {}, `${data.id ?? "the font"}'s ${alternate.name}`))) kerning[Array.from(pair, item => item === alternate.char || item === char ? alternate.key : item).join("")] = amount
    return { key: alternate.key, name: alternate.name, char, default: alternate.default ?? [] }
  })
  return { alternates, kerning }
}

function isDefaultCreeper(alternates, letterCase, kerning) {
  if (alternates.length !== 1) return false
  const [only] = alternates
  return only.key === CREEPER && only.name === CREEPER_NAME && only.char === creeperAlternate(letterCase).char && only.default.length === 1 && only.default[0] === "top" && !kerning.size
}

export function savedAlternates(font, characters, kerning) {
  const listed = alternatesOf(font).filter(alternate => characters.includes(alternate.key))
  const charOf = new Map(listed.filter(alternate => isAlternateKey(alternate.key)).map(alternate => [alternate.key, alternate.char]))
  const shared = {}
  const own = new Map()
  for (const [pair, amount] of Object.entries(kerning)) {
    const owner = Array.from(pair).find(char => charOf.has(char))
    if (!owner) {
      shared[pair] = amount
      continue
    }
    if (!own.has(owner)) own.set(owner, {})
    own.get(owner)[Array.from(pair, char => charOf.get(char) ?? char).join("")] = amount
  }
  const order = characters.filter(char => !charOf.has(char))
  const keys = new Map(Array.from(charOf.keys(), (key, index) => [key, alternateKey(index)]))
  if (!listed.length || isDefaultCreeper(listed, font.letterCase, own)) return { order, keys, alternates: null, kerning: shared }
  const alternates = listed.map(alternate => ({ name: alternate.name, char: alternate.char, ...(!isAlternateKey(alternate.key) && { glyph: alternate.key }), ...(alternate.default.length && { default: alternate.default }), ...(own.has(alternate.key) && { kerning: groupedKerning(own.get(alternate.key)) }) }))
  return { order, keys, alternates, kerning: shared }
}
