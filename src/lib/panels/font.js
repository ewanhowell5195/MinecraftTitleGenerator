import { fontSpace, fontTerminatorSpace, hasTerminators } from "../geometry/layout.js"
import { isCustomFont } from "../settings/settings.js"
import { alternateOn } from "../font/alternates.js"
import { host } from "./host.js"

export const CURVES_PANEL = {
  id: "curves",
  title: "Curved faces",
  shown: (get, { object }) => isCustomFont(object.font) && object.customFont?.kind === "outline",
  controls: [
    { type: "slider", key: "curveAngle", label: "Face angle", min: 0, max: 90, hint: "How steep a curve can get and still count as a top or bottom face." },
    { type: "slider", key: "curveHeight", label: "Face height", min: 0, max: 50, hint: "How far a top or bottom face can reach into the letter, as a percentage of the cap height." },
    { type: "toggle", key: "fadeCurves", label: "Fade curved edges", hint: "Top and bottom faces fade out round curves instead of stopping sharply, into the sides when they are on", shown: get => get("customFont").mesh }
  ]
}

function shownAlternates({ font }) {
  if (!font?.alternates?.length) return []
  const raw = host.selection ? host.selection.value.filter(other => other.shape === null).map(other => other.text).join("") : host.lineText(host.line.value)
  const text = font.multicase ? raw : raw.toLowerCase()
  return font.alternates.filter(alternate => text.includes(alternate.char))
}

function chosenAlternates(chosen, alternate, on, type) {
  const { [alternate.name]: old, ...rest } = chosen ?? {}
  return on === alternate.default.includes(type) ? rest : { ...rest, [alternate.name]: on }
}

export const ALTERNATES_PANEL = {
  id: "alternates",
  title: "Alternate characters",
  shown: (get, context) => shownAlternates(context).length > 0,
  controls: (get, context) => shownAlternates(context).map(alternate => ({
    type: "toggle",
    key: "alternates",
    id: alternate.name,
    label: alternate.name,
    read: read => alternateOn(alternate, read("alternates"), read("type")),
    write: (on, { get: read, set }) => set("alternates", chosenAlternates(read("alternates"), alternate, on, read("type")))
  })).concat({ type: "hint", text: "Split a word off to set these for just part of the text." })
}

export const TERMINATORS_PANEL = {
  id: "terminators",
  title: "Terminators",
  shown: (get, { font }) => hasTerminators(font) && !font.forcedTerminators,
  controls: [
    { type: "toggle", key: "terminators", label: "Line terminators", hint: "Adds the end pieces either side of the text" }
  ]
}

export const SPACING_PANEL = {
  id: "spacing",
  title: "Spacing",
  controls: [
    { type: "slider", key: "spacing", label: "Character spacing", min: -6, max: 20, typedMin: -32, typedMax: 64, step: 0.1 },
    { type: "slider", key: "spaceWidth", label: "Word spacing", min: 0, max: (get, { font }) => Math.max(40, fontSpace(font) * 2), step: 0.1, read: (get, { font }) => get("spaceWidth") ?? fontSpace(font) },
    { type: "slider", key: "terminatorSpace", label: "Terminator spacing", min: 0, max: (get, { font }) => Math.max(40, fontTerminatorSpace(font) * 2), step: 0.1, read: (get, { font }) => get("terminatorSpace") ?? fontTerminatorSpace(font), shown: (get, { font }) => hasTerminators(font) && (get("terminators") || !!font.forcedTerminators) },
    { type: "toggle", key: "kerning", label: "Kerning", shown: (get, { font }) => Object.keys(font?.kerning ?? {}).length > 0 }
  ]
}
