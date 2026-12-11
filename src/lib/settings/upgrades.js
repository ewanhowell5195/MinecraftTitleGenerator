import { UPDATE_DEPTH, typeDefaults } from "./defaults.js"

export const FILE_VERSION = 11
const OLD_WAVE = { level: 45, randomness: 60 }
const OLD_EDITION_FADE = 75

function restartTilesPerCharacter(entry) {
  return entry.textureSource === "tileable" ? { tileablePerCharacter: true, ...entry } : entry
}

function restartLineTiles(line) {
  const restarted = restartTilesPerCharacter(line)
  return Array.isArray(line.words) ? { ...restarted, words: line.words.map(restartTilesPerCharacter) } : restarted
}

function separateMatchScale(line) {
  if (line.matchWidth === undefined || line.matchWidth === null) return line
  const { scaleX, linkScale, ...upgraded } = line
  if (scaleX !== undefined) upgraded.matchScale = scaleX
  if (linkScale === undefined || linkScale === null) return upgraded
  return { ...upgraded, matchScaleY: true, scaleY: linkScale }
}

function widenBlockSerif(line) {
  if (line.font !== "block-serif") return line
  return { ...line, spacing: (line.spacing ?? typeDefaults(line.type ?? "top").spacing) + 2 }
}

function anchorDepthAtFront(line) {
  if ((line.type ?? "top") === "bottom" || "depthAnchor" in line) return line
  const deepened = "depth" in line || "wordDepth" in line || Array.isArray(line.words) && line.words.some(word => "wordDepth" in word)
  return deepened ? { ...line, depthAnchor: "front" } : line
}

function turnDoorsInPlace(line) {
  return line.twistDoor && !("twistDoorRoll" in line) ? { ...line, twistDoorRoll: false } : line
}

function oldWave(layer) {
  if (layer.overlay === "wave") return { randomness: OLD_WAVE.randomness, ...layer }
  if (layer.overlay === "wave_inverted") return { randomness: OLD_WAVE.randomness, ...layer, overlay: "wave", angle: 180, level: 100 - (layer.level ?? OLD_WAVE.level) }
  return layer
}

function turnInvertedWaves(value) {
  if (Array.isArray(value)) return value.map(turnInvertedWaves)
  if (!value || typeof value !== "object") return value
  return oldWave(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, turnInvertedWaves(item)])))
}

function matchFullRow(line) {
  return line.matchWidth !== undefined && line.matchWidth !== null && !("matchBottom" in line) ? { ...line, matchBottom: false } : line
}

function oldEditionFades(values) {
  const faded = { internalFade: OLD_EDITION_FADE, sideFade: OLD_EDITION_FADE, ...values }
  return Array.isArray(values.layerSettings) ? { ...faded, layerSettings: values.layerSettings.map(oldEditionFades) } : faded
}

function keepLayerFades(word) {
  return Array.isArray(word.layerSettings) ? { ...word, layerSettings: word.layerSettings.map(oldEditionFades) } : word
}

function keepEditionFades(line) {
  if (line.type !== "small") return line
  const faded = oldEditionFades(line)
  return Array.isArray(line.words) ? { ...faded, words: line.words.map(keepLayerFades) } : faded
}

const FLAT_FONTS = ["minecraft-ten-outline", "minecraft-gui", "supplementaries"]

function flatCustomFont({ kind, data }) {
  if (kind !== "json" || typeof data !== "string") return false
  const comma = data.indexOf(",")
  const body = data.slice(comma + 1)
  try {
    return !!JSON.parse(data.slice(0, comma).endsWith(";base64") ? atob(body) : decodeURIComponent(body)).flat
  } catch {
    return false
  }
}

function deepen(values, key) {
  return typeof values[key] === "number" ? { ...values, [key]: values[key] + UPDATE_DEPTH } : values
}

function storeUpdateDepth(line) {
  if (line.type !== "bottom") return line
  if (line.customFont ? flatCustomFont(line.customFont) : FLAT_FONTS.includes(line.font)) return "depth" in line ? line : { ...line, depth: typeDefaults("top").depth }
  const deepened = deepen(deepen(line, "depth"), "wordDepth")
  return Array.isArray(line.words) ? { ...deepened, words: line.words.map(word => deepen(word, "wordDepth")) } : deepened
}

const VERSION_2 = ["C", "E", "F", "N", "3", "4", "&", "?", "-", "_"].map(char => `Version 2 ${char}`)

function chosenAlternates(values, font) {
  const { creeperFace, ...rest } = values
  const version2 = font === "minecraft-ten-v2"
  const creeper = font === "minecraft-ten-simlish" ? false : creeperFace
  if (creeper === undefined && !version2) return values
  return { ...rest, alternates: { ...rest.alternates, ...(creeper !== undefined && { "Creeper A": creeper }), ...(version2 && Object.fromEntries(VERSION_2.map(name => [name, true]))) } }
}

function alternateCharacters(line) {
  const chosen = chosenAlternates(line, line.font)
  const upgraded = line.font === "minecraft-ten-v2" ? { ...chosen, font: "minecraft-ten" } : chosen
  return Array.isArray(line.words) ? { ...upgraded, words: line.words.map(word => "creeperFace" in word ? chosenAlternates(word, line.font) : word) } : upgraded
}

const UPGRADES = [[2, restartLineTiles], [3, separateMatchScale], [4, widenBlockSerif], [5, anchorDepthAtFront], [6, turnDoorsInPlace], [7, turnInvertedWaves], [8, matchFullRow], [9, keepEditionFades], [10, storeUpdateDepth], [11, alternateCharacters]]

export function upgradeLine(line, version) {
  return UPGRADES.reduce((upgraded, [to, upgrade]) => version < to ? upgrade(upgraded) : upgraded, line)
}

const TWIST_ANCHORS = [["twistRibbonAnchor", "twistRibbonCentre", "twistRibbonMirror"], ["twistDoorAnchor", "twistDoorCentre", "twistDoorSame"]]
const ANCHOR_CENTRES = { left: 0, centre: 50, right: 100 }

export function twistCentres(values) {
  const converted = { ...values }
  for (const [anchor, centre, same] of TWIST_ANCHORS) {
    if (!(anchor in converted)) continue
    converted[centre] ??= ANCHOR_CENTRES[converted[anchor]] ?? 50
    if (converted[anchor] === "right") converted[same] = true
    delete converted[anchor]
  }
  return converted
}
