import { beforeEach, describe, test } from "node:test"
import assert from "node:assert/strict"
import { fakeTimeouts, quietStorage, viteEnv } from "../helpers/browser.js"

viteEnv({ DEV: true })

let fetchCalls = 0

function countFetch() {
  fetchCalls++
  throw new Error("fetch must not be called")
}

globalThis.fetch = countFetch
quietStorage()
fakeTimeouts()

const { typeDefaults } = await import("#lib/settings/defaults.js")
const { snapshot } = await import("#lib/settings/settings.js")
const { upgradeLine } = await import("#lib/settings/upgrades.js")
const { LAYER } = await import("#lib/settings/textureDefaults.js")
const { createObject } = await import("#lib/settings/objects.js")
const { keepTexture } = await import("#lib/title/objects.js")
const { runtime, scene } = await import("#lib/state/scene.js")
const { isDefaultTitle, openTitle, resetTitle, saveTitle } = await import("#lib/state/titleFile.js")
const { fileError } = await import("#lib/state/notices.js")
const { setTitle: setScene } = await import("../helpers/scene.js")

const REAL_FILE = { format: "minecraft-title", version: 1, lines: [{ texture: "cracked" }, { type: "bottom", matchWidth: 0, scaleX: 0.7977, words: [{ text: "title", texture: "fired", hue: 359, customBorder: true, borderColour: "#230f00" }, { text: "generator", texture: "fired", hue: 180, customBorder: true, borderColour: "#001329", customEdge: true, edgeColour: "#11467d" }] }] }

const blobs = []
const downloads = []

function captureBlob(blob) {
  blobs.push(blob)
  return `blob:title-${blobs.length}`
}

function recordClick(link) {
  downloads.push({ name: link.download, href: link.href })
}

URL.createObjectURL = captureBlob
URL.revokeObjectURL = () => {}
globalThis.document = { createElement: () => ({ click() { recordClick(this) } }) }

function fileOf(content, name = "test.mctitle") {
  return { name, text: async () => typeof content === "string" ? content : JSON.stringify(content) }
}

function title(lines, extra = {}) {
  return { format: "minecraft-title", version: 1, lines, ...extra }
}

function make(type, values = {}) {
  return createObject({ ...typeDefaults(type), ...values })
}

async function save() {
  saveTitle()
  return JSON.parse(await blobs[blobs.length - 1].text())
}

async function savedLines(...objects) {
  setScene(...objects)
  return (await save()).lines
}

async function open(lines) {
  await openTitle(fileOf(title(lines)))
  assert.equal(fileError.value, null)
  return scene.objects
}

function normalised() {
  return scene.objects.map(object => ({ ...snapshot(object), matchWidth: scene.objects.findIndex(other => other.id === object.matchWidth), group: object.group === null ? -1 : scene.objects.findIndex(other => other.group === object.group) }))
}

beforeEach(() => {
  fileError.value = null
  setScene(createObject({ text: "before" }))
})

describe("the real title file", () => {
  test("opens with the settings it was saved with", async () => {
    await openTitle(fileOf(REAL_FILE))
    assert.equal(fileError.value, null)
    assert.equal(scene.objects.length, 3)
    const [first, word, generator] = scene.objects
    assert.deepEqual(snapshot(first), { ...typeDefaults("top"), texture: "cracked" })
    assert.deepEqual(snapshot(word), { ...typeDefaults("bottom"), text: "title", texture: "fired", hue: 359, customBorder: true, borderColour: "#230f00", matchWidth: first.id, matchBottom: false, matchScale: 0.7977, group: word.group })
    assert.deepEqual(snapshot(generator), { ...typeDefaults("bottom"), text: "generator", texture: "fired", hue: 180, customBorder: true, borderColour: "#001329", customEdge: true, edgeColour: "#11467d", matchWidth: first.id, matchBottom: false, matchScale: 0.7977, group: word.group })
    assert.notEqual(word.group, null)
    assert.equal(scene.selected, first.id)
    assert.equal(scene.selectedGroup, null)
  })

  test("a custom shape keeps its PNG, a premade one drops a leftover custom font", async () => {
    const customFont = { kind: "silhouette", fileName: "shape.png", data: "data:image/png;base64,AAAA" }
    const [custom, premade] = await savedLines(make("top", { shape: "custom", customFont }), make("top", { shape: "cube", customFont }))
    assert.deepEqual(custom, { shape: "custom", customFont })
    assert.deepEqual(premade, { shape: "cube" })
  })

  test("saves back without the scale that gets solved", async () => {
    await openTitle(fileOf(REAL_FILE))
    const saved = await save()
    assert.deepEqual(saved, { format: "minecraft-title", version: 11, lines: [{ texture: "cracked" }, { type: "bottom", matchWidth: 0, matchBottom: false, words: [{ text: "title", texture: "fired", hue: 359, customBorder: true, borderColour: "#230f00" }, { text: "generator", texture: "fired", hue: 180, customBorder: true, borderColour: "#001329", customEdge: true, edgeColour: "#11467d" }] }] })
  })

  test("opens the same after saving", async () => {
    await openTitle(fileOf(REAL_FILE))
    const before = normalised().map(({ matchScale, ...values }) => values)
    const saved = await save()
    await openTitle(fileOf(saved))
    assert.equal(fileError.value, null)
    assert.deepEqual(normalised().map(({ matchScale, ...values }) => values), before)
  })
})

describe("saving trims settings", () => {
  test("a brand new title saves an empty line", async () => {
    setScene(createObject())
    assert.deepEqual(await save(), { format: "minecraft-title", version: 11, lines: [{}] })
  })

  test("an object at its type defaults saves only its type", async () => {
    assert.deepEqual(await savedLines(make("top")), [{}])
    assert.deepEqual(await savedLines(make("bottom")), [{ type: "bottom" }])
    assert.deepEqual(await savedLines(make("small")), [{ type: "small" }])
  })

  test("only values that differ are saved", async () => {
    assert.deepEqual(await savedLines(make("top", { text: "hello", hue: 0, saturation: 50 })), [{ text: "hello", saturation: 50 }])
  })

  test("settings only a deeper layer uses are saved", async () => {
    const [saved] = await savedLines(make("top", { separateTexture: true, arcGradient: true, disableFontOverlay: true, layerSettings: [{ textureSource: "gradient" }] }))
    assert.deepEqual([saved.arcGradient, saved.disableFontOverlay], [true, true])
  })

  test("defaults are compared against the object's own type", async () => {
    assert.deepEqual(await savedLines(make("bottom", { fade: false })), [{ type: "bottom", fade: false }])
    assert.deepEqual(await savedLines(make("top", { fade: true, outerFade: 50 })), [{ fade: true, outerFade: 50 }])
    assert.deepEqual(await savedLines(make("bottom", { fade: true, outerFade: 50 })), [{ type: "bottom" }])
    assert.deepEqual(await savedLines(make("small", { border: 2 })), [{ type: "small", border: 2 }])
    assert.deepEqual(await savedLines(make("top", { clipHoles: false })), [{ clipHoles: false }])
    assert.deepEqual(await savedLines(make("small", { clipHoles: true })), [{ type: "small", clipHoles: true }])
  })

  test("only the settings of the current texture source are saved", async () => {
    const stops = [{ colour: "#000000", position: 0 }]
    const values = { texture: "a", textureVariant: "b", tileable: "dirt", tileableVariant: "c", tileableScale: 5, tileableRandomMirroring: true, stops, smooth: false, gradientAngle: 10, disableFontOverlay: true }
    assert.deepEqual(await savedLines(make("top", values)), [{ texture: "a", textureVariant: "b" }])
    assert.deepEqual(await savedLines(make("top", { ...values, textureSource: "tileable" })), [{ textureSource: "tileable", tileable: "dirt", tileableVariant: "c", tileableScale: 5, tileableRandomMirroring: true, disableFontOverlay: true }])
    assert.deepEqual(await savedLines(make("top", { ...values, textureSource: "gradient" })), [{ textureSource: "gradient", stops, smooth: false, gradientAngle: 10, disableFontOverlay: true }])
  })

  test("only the settings of the current tileable source are saved", async () => {
    const values = { textureSource: "tileable", tileable: "dirt", tileableVariant: "c", minecraftTexture: "stone", minecraftVersion: "1.8.9" }
    assert.deepEqual(await savedLines(make("top", values)), [{ textureSource: "tileable", tileable: "dirt", tileableVariant: "c" }])
    assert.deepEqual(await savedLines(make("top", { ...values, tileableSource: "minecraft" })), [{ textureSource: "tileable", tileableSource: "minecraft", minecraftTexture: "stone", minecraftVersion: "1.8.9" }])
    assert.deepEqual(await savedLines(make("top", { ...values, textureSource: "premade", texture: "a", tileableSource: "minecraft" })), [{ texture: "a" }])
  })

  test("overlay layers are only saved in custom mode", async () => {
    const layers = [{ ...LAYER, overlay: "dust" }]
    assert.deepEqual(await savedLines(make("top", { overlays: layers, edgeOverlays: layers })), [{}])
    assert.deepEqual(await savedLines(make("top", { overlayMode: "custom", overlays: layers, edgeOverlays: layers })), [{ overlayMode: "custom", overlays: [{ overlay: "dust" }] }])
    assert.deepEqual(await savedLines(make("top", { edgeOverlayMode: "custom", overlays: layers, edgeOverlays: layers })), [{ edgeOverlayMode: "custom", edgeOverlays: [{ overlay: "dust" }] }])
  })

  test("custom colours are only saved when switched on", async () => {
    assert.deepEqual(await savedLines(make("top", { borderColour: "#111111", edgeColour: "#222222" })), [{}])
    assert.deepEqual(await savedLines(make("top", { customBorder: true, borderColour: "#111111", customEdge: true, edgeColour: "#222222" })), [{ customBorder: true, borderColour: "#111111", customEdge: true, edgeColour: "#222222" }])
  })

  test("the outer fade is only saved when fading", async () => {
    assert.deepEqual(await savedLines(make("top", { outerFade: 90 })), [{}])
    assert.deepEqual(await savedLines(make("top", { fade: true, outerFade: 90 })), [{ fade: true, outerFade: 90 }])
  })

  test("inner face settings are only saved when inner faces are on", async () => {
    const values = { fadeInternal: false, internalFade: 40, customInternal: true, internalColour: "#111111", internalBrightness: 1 }
    assert.deepEqual(await savedLines(make("top", values)), [{}])
    assert.deepEqual(await savedLines(make("top", { ...values, internalFaces: true })), [{ internalFaces: true, fadeInternal: false, customInternal: true, internalColour: "#111111", internalBrightness: 1 }])
    assert.deepEqual(await savedLines(make("top", { internalFaces: true, internalFade: 40, internalColour: "#111111" })), [{ internalFaces: true, internalFade: 40 }])
  })

  test("custom face gradients are only saved when they are in use", async () => {
    const edgeStops = [{ colour: "#111111", position: 0 }, { colour: "#222222", position: 100 }]
    assert.deepEqual(await savedLines(make("top", { edgeFill: "gradient", edgeStops })), [{}])
    assert.deepEqual(await savedLines(make("top", { customEdge: true, edgeStops, edgeSmooth: false })), [{ customEdge: true }])
    assert.deepEqual(await savedLines(make("top", { customEdge: true, edgeColour: "#333333", edgeFill: "gradient", edgeStops })), [{ customEdge: true, edgeFill: "gradient", edgeStops }])
    assert.deepEqual(await savedLines(make("top", { internalFaces: true, customInternal: true, internalDirection: "along", internalFill: "gradient", internalStops: edgeStops })), [{ internalFaces: true, customInternal: true, internalFill: "gradient", internalStops: edgeStops, internalDirection: "along" }])
    assert.deepEqual(await savedLines(make("top", { customSide: true, sideFill: "gradient", sideDirection: "along" })), [{}])
  })

  test("side face settings are only saved when side faces are on", async () => {
    const values = { fadeSides: false, sideFade: 40, customSide: true, sideColour: "#111111", sideBrightness: 1 }
    assert.deepEqual(await savedLines(make("top", values)), [{}])
    assert.deepEqual(await savedLines(make("top", { ...values, sideFaces: true })), [{ sideFaces: true, fadeSides: false, customSide: true, sideColour: "#111111", sideBrightness: 1 }])
    assert.deepEqual(await savedLines(make("top", { sideFaces: true, sideFade: 40, sideColour: "#111111" })), [{ sideFaces: true, sideFade: 40 }])
  })

  test("arc settings follow the arc mode", async () => {
    const twisted = { twistRibbon: 30, twistRibbonCentre: 0, twistRibbonMirror: true, twistDoor: 0, twistDoorCentre: 100, twistDoorSame: true }
    assert.deepEqual(await savedLines(make("top", twisted)), [{ twistRibbon: 30, twistRibbonCentre: 0, twistRibbonMirror: true }])
    assert.deepEqual(await savedLines(make("top", { ...twisted, twistRibbon: 0 })), [{}])
    const fanned = { twistFan: -45, twistFanCentre: 100, twistFanRoll: false }
    assert.deepEqual(await savedLines(make("top", fanned)), [fanned])
    assert.deepEqual(await savedLines(make("top", { ...fanned, twistFan: 0 })), [{}])
    const values = { arcTop: 3, arcBottom: 2, arcMove: 5, arcMarked: false }
    assert.deepEqual(await savedLines(make("top", values)), [{ arcTop: 3, arcBottom: 2, arcMarked: false }])
    assert.deepEqual(await savedLines(make("top", { ...values, arcMode: "move" })), [{ arcMode: "move", arcMove: 5 }])
  })

  test("a gradient that follows the curve is saved in either arc mode, and only for a gradient", async () => {
    const stops = [{ colour: "#000000", position: 0 }, { colour: "#ffffff", position: 100 }]
    assert.deepEqual(await savedLines(make("top", { textureSource: "gradient", stops, arcGradient: true })), [{ textureSource: "gradient", stops, arcGradient: true }])
    assert.deepEqual(await savedLines(make("top", { textureSource: "gradient", stops, arcGradient: true, arcMode: "move", arcMove: 5 })), [{ arcMode: "move", arcMove: 5, arcGradient: true, textureSource: "gradient", stops }])
    assert.deepEqual(await savedLines(make("top", { arcGradient: true })), [{}])
  })

  test("word arc settings follow the word arc mode", async () => {
    const values = { wordArcTop: 3, wordArcBottom: 2, wordArcMove: 5, wordArcMarked: false }
    assert.deepEqual(await savedLines(make("top", values)), [{ wordArcTop: 3, wordArcBottom: 2, wordArcMarked: false }])
    assert.deepEqual(await savedLines(make("top", { ...values, wordArcMode: "move" })), [{ wordArcMode: "move", wordArcMove: 5 }])
  })

  test("word twist settings are only saved while that twist turns", async () => {
    const ribbon = { wordTwistRibbon: 30, wordTwistRibbonCentre: 0, wordTwistRibbonMirror: true }
    const door = { wordTwistDoor: -20, wordTwistDoorCentre: 100, wordTwistDoorSame: true, wordTwistDoorRoll: false }
    const fan = { wordTwistFan: 45, wordTwistFanCentre: 25, wordTwistFanRoll: false }
    assert.deepEqual(await savedLines(make("top", { ...ribbon, ...door, ...fan })), [{ ...ribbon, ...door, ...fan }])
    assert.deepEqual(await savedLines(make("top", { ...ribbon, wordTwistRibbon: 0 })), [{}])
    assert.deepEqual(await savedLines(make("top", { ...door, wordTwistDoor: 0 })), [{}])
    assert.deepEqual(await savedLines(make("top", { ...fan, wordTwistFan: 0 })), [{}])
    assert.deepEqual(await savedLines(make("top", { ...ribbon, ...fan, wordTwistFan: 0 })), [ribbon])
  })

  test("a solved scale is left out", async () => {
    const reference = make("top")
    const target = make("bottom", { matchWidth: reference.id, matchScale: 1.5, scaleX: 1.2, scaleY: 2 })
    assert.deepEqual(await savedLines(reference, target), [{}, { type: "bottom", matchWidth: 0, scaleX: 1.2, scaleY: 2 }])
  })

  test("widest part is saved with its match, and left out without one", async () => {
    const reference = make("top")
    const target = make("bottom", { matchWidth: reference.id, matchBottom: false })
    assert.deepEqual(await savedLines(reference, target), [{}, { type: "bottom", matchWidth: 0, matchBottom: false }])
    target.matchWidth = null
    assert.deepEqual((await save()).lines, [{}, { type: "bottom" }])
  })

  test("a solved sideways move is left out, and kept while the reference is hidden", async () => {
    const reference = make("top")
    const target = make("bottom", { matchWidth: reference.id, matchOffset: -10 })
    assert.deepEqual(await savedLines(reference, target), [{}, { type: "bottom", matchWidth: 0 }])
    reference.hidden = true
    assert.equal((await save()).lines[1].matchOffset, -10)
  })

  test("matching Y too is saved with its match, and left out without one", async () => {
    const reference = make("top")
    const target = make("bottom", { matchWidth: reference.id, matchScaleY: true, matchScale: 2 })
    assert.deepEqual(await savedLines(reference, target), [{}, { type: "bottom", matchWidth: 0, matchScaleY: true }])
    target.matchWidth = null
    assert.deepEqual((await save()).lines[1], { type: "bottom", matchScale: 2 })
  })

  test("a scale matched to a hidden line is kept", async () => {
    const reference = make("top", { hidden: true })
    const target = make("bottom", { matchWidth: reference.id, matchScaleY: true, matchScale: 2, scaleY: 1.5 })
    assert.deepEqual(await savedLines(reference, target), [{ hidden: true }, { type: "bottom", matchWidth: 0, matchScaleY: true, matchScale: 2, scaleY: 1.5 }])
  })

  test("a chain is solved by whether its last line is visible", async () => {
    const end = make("top", { hidden: true })
    const middle = make("top", { matchWidth: end.id, matchScale: 2 })
    const start = make("top", { matchWidth: middle.id, matchScale: 3 })
    assert.deepEqual(await savedLines(start, middle, end), [{ matchWidth: 1, matchScale: 3 }, { matchWidth: 2, matchScale: 2 }, { hidden: true }])
    end.hidden = false
    assert.deepEqual((await save()).lines, [{ matchWidth: 1 }, { matchWidth: 2 }, {}])
  })
})

describe("saving multi-word lines", () => {
  test("line settings go on the line and word settings on the words", async () => {
    const line = { group: 7, depth: 30, border: 4 }
    const lines = await savedLines(make("top", { ...line, text: "a", texture: "x" }), make("top", { ...line, text: "b", spaceBefore: false, texture: "y", hue: 10 }), make("top", { ...line, text: "c" }))
    assert.deepEqual(lines, [{ depth: 30, border: 4, words: [{ text: "a", texture: "x" }, { text: "b", spaceBefore: false, texture: "y", hue: 10 }, { text: "c" }] }])
  })

  test("the first word's line settings stand for the line", async () => {
    const lines = await savedLines(make("top", { group: 7, text: "a", depth: 30 }), make("top", { group: 7, text: "b", depth: 40 }))
    assert.deepEqual(lines, [{ depth: 30, words: [{ text: "a" }, { text: "b" }] }])
  })

  test("the type goes on the line", async () => {
    const lines = await savedLines(make("bottom", { group: 7, text: "a" }), make("bottom", { group: 7, text: "b" }))
    assert.deepEqual(lines, [{ type: "bottom", words: [{ text: "a" }, { text: "b" }] }])
  })

  test("twist centres go on the line", async () => {
    const twist = { group: 7, twistRibbon: 20, twistRibbonCentre: 25 }
    const lines = await savedLines(make("top", { ...twist, text: "a" }), make("top", { ...twist, text: "b" }))
    assert.deepEqual(lines, [{ twistRibbon: 20, twistRibbonCentre: 25, words: [{ text: "a" }, { text: "b" }] }])
  })

  test("fan settings go on the line", async () => {
    const fan = { group: 7, twistFan: 30, twistFanCentre: 0, twistFanRoll: false }
    const lines = await savedLines(make("top", { ...fan, text: "a" }), make("top", { ...fan, text: "b" }))
    assert.deepEqual(lines, [{ twistFan: 30, twistFanCentre: 0, twistFanRoll: false, words: [{ text: "a" }, { text: "b" }] }])
  })

  test("word twists stay on their own words", async () => {
    const lines = await savedLines(make("top", { group: 7, text: "a", wordTwistFan: 30, wordTwistFanCentre: 0 }), make("top", { group: 7, text: "b", wordTwistDoor: -40, wordTwistDoorRoll: false, wordTwistFanCentre: 0 }))
    assert.deepEqual(lines, [{ words: [{ text: "a", wordTwistFan: 30, wordTwistFanCentre: 0 }, { text: "b", wordTwistDoor: -40, wordTwistDoorRoll: false }] }])
  })

  test("a hidden word is saved on that word", async () => {
    const lines = await savedLines(make("top", { group: 7, text: "a" }), make("top", { group: 7, text: "b", hidden: true }))
    assert.deepEqual(lines, [{ words: [{ text: "a" }, { text: "b", hidden: true }] }])
  })

  test("different groups stay separate lines", async () => {
    const lines = await savedLines(make("top", { group: 1, text: "a" }), make("top", { group: 1, text: "b" }), make("top", { group: 2, text: "c" }), make("top", { group: 2, text: "d" }), make("top", { text: "e" }))
    assert.deepEqual(lines, [{ words: [{ text: "a" }, { text: "b" }] }, { words: [{ text: "c" }, { text: "d" }] }, { text: "e" }])
  })

  test("a word's unused settings are judged by that word", async () => {
    const lines = await savedLines(make("top", { group: 1, text: "a", customBorder: true, borderColour: "#111111" }), make("top", { group: 1, text: "b", borderColour: "#222222" }))
    assert.deepEqual(lines, [{ words: [{ text: "a", customBorder: true, borderColour: "#111111" }, { text: "b" }] }])
  })
})

describe("matchWidth indexes", () => {
  test("saving turns ids into line numbers", async () => {
    const reference = make("top", { text: "a", group: 5 })
    const second = make("top", { text: "b", group: 5 })
    const third = make("top", { text: "c", matchWidth: reference.id })
    assert.deepEqual(await savedLines(reference, second, third), [{ words: [{ text: "a" }, { text: "b" }] }, { text: "c", matchWidth: 0 }])
  })

  test("saving counts lines rather than words", async () => {
    const reference = make("top", { text: "r" })
    const lines = await savedLines(make("top", { group: 5, text: "a" }), make("top", { group: 5, text: "b" }), reference, make("top", { text: "c", matchWidth: reference.id }))
    assert.equal(lines[1].text, "r")
    assert.equal(lines[1].matchWidth, undefined)
    assert.equal(lines[2].matchWidth, 1)
  })

  test("saving handles a line matching a later line", async () => {
    const later = make("top", { text: "later" })
    const lines = await savedLines(make("top", { text: "early", matchWidth: later.id }), later)
    assert.equal(lines[0].matchWidth, 1)
  })

  test("saving a matched multi-word line puts the number on the line", async () => {
    const reference = make("top", { text: "r" })
    const lines = await savedLines(reference, make("top", { group: 5, text: "a", matchWidth: reference.id }), make("top", { group: 5, text: "b", matchWidth: reference.id }))
    assert.deepEqual(lines[1], { matchWidth: 0, words: [{ text: "a" }, { text: "b" }] })
  })

  test("opening turns line numbers into ids", async () => {
    const [first, second] = await open([{ text: "first" }, { text: "second", matchWidth: 0 }])
    assert.equal(second.matchWidth, first.id)
    assert.equal(first.matchWidth, null)
  })

  test("opening a line that says it matches nothing leaves it unmatched", async () => {
    const [first, second] = await open([{ text: "first", matchWidth: null }, { matchWidth: null, words: [{ text: "second" }] }])
    assert.equal(first.matchWidth, null)
    assert.equal(second.matchWidth, null)
  })

  test("opening points at the first word of a line", async () => {
    const [a, , c] = await open([{ words: [{ text: "a" }, { text: "b" }] }, { text: "c", matchWidth: 0 }])
    assert.equal(c.matchWidth, a.id)
  })

  test("opening counts lines rather than words", async () => {
    const objects = await open([{ words: [{ text: "a" }, { text: "b" }] }, { text: "c" }, { text: "d", matchWidth: 1 }])
    assert.equal(objects[3].matchWidth, objects[2].id)
  })

  test("opening gives every word of a matched line the same reference", async () => {
    const [reference, a, b] = await open([{ text: "r" }, { matchWidth: 0, words: [{ text: "a" }, { text: "b" }] }])
    assert.equal(a.matchWidth, reference.id)
    assert.equal(b.matchWidth, reference.id)
  })

  test("opening handles a line matching a later line", async () => {
    const [early, later] = await open([{ matchWidth: 1 }, {}])
    assert.equal(early.matchWidth, later.id)
    assert.equal(later.matchWidth, null)
  })

  test("a chain of matches survives saving and opening", async () => {
    await open([{ text: "a", matchWidth: 1 }, { text: "b", matchWidth: 2 }, { text: "c" }])
    const saved = await save()
    assert.deepEqual(saved.lines, [{ text: "a", matchWidth: 1, matchBottom: false }, { text: "b", matchWidth: 2, matchBottom: false }, { text: "c" }])
    const [a, b, c] = await open(saved.lines)
    assert.equal(a.matchWidth, b.id)
    assert.equal(b.matchWidth, c.id)
  })
})

describe("overlay layers", () => {
  test("saving trims each layer to what differs from LAYER", async () => {
    const lines = await savedLines(make("top", {
      overlayMode: "custom",
      overlays: [{ ...LAYER, overlay: "scratches" }, { ...LAYER, overlay: "dust", opacity: 50, blend: "screen", size: 3 }],
      edgeOverlayMode: "custom",
      edgeOverlays: [{ ...LAYER, overlay: "rim", source: "upload", file: "data:image/png;base64,AA", colour: "#123456", colourBlend: "screen" }]
    }))
    assert.deepEqual(lines, [{
      overlayMode: "custom",
      overlays: [{ overlay: "scratches" }, { overlay: "dust", opacity: 50, blend: "screen", size: 3 }],
      edgeOverlayMode: "custom",
      edgeOverlays: [{ overlay: "rim", source: "upload", file: "data:image/png;base64,AA", colour: "#123456", colourBlend: "screen" }]
    }])
  })

  test("saving keeps a hidden layer hidden and drops visible layers' hidden flag", async () => {
    const lines = await savedLines(make("top", { overlayMode: "custom", overlays: [{ ...LAYER, overlay: "dust", hidden: true }, { ...LAYER, overlay: "scratches" }], edgeOverlayMode: "custom", edgeOverlays: [{ ...LAYER, overlay: "rim", hidden: true }] }))
    assert.deepEqual(lines, [{ overlayMode: "custom", overlays: [{ overlay: "dust", hidden: true }, { overlay: "scratches" }], edgeOverlayMode: "custom", edgeOverlays: [{ overlay: "rim", hidden: true }] }])
    const [object] = await open(lines)
    assert.deepEqual(snapshot(object).overlays, [{ ...LAYER, overlay: "dust", hidden: true }, { ...LAYER, overlay: "scratches" }])
    assert.deepEqual(snapshot(object).edgeOverlays, [{ ...LAYER, overlay: "rim", hidden: true }])
  })

  test("opening fills each layer back in", async () => {
    const [object] = await open([{ overlayMode: "custom", overlays: [{ overlay: "dust", opacity: 50, size: 3 }], edgeOverlayMode: "custom", edgeOverlays: [{ overlay: "rim" }] }])
    assert.deepEqual(snapshot(object).overlays, [{ ...LAYER, overlay: "dust", opacity: 50, size: 3 }])
    assert.deepEqual(snapshot(object).edgeOverlays, [{ ...LAYER, overlay: "rim" }])
  })

  test("saving does not change the layers in the scene", async () => {
    const overlays = [{ ...LAYER, overlay: "dust" }]
    setScene(make("top", { overlayMode: "custom", overlays }))
    await save()
    assert.deepEqual(snapshot(scene.objects[0]).overlays, overlays)
  })
})

describe("opening", () => {
  test("missing settings take the line's type defaults", async () => {
    await openTitle(fileOf(title([{}, { type: "bottom" }, { type: "small" }], { version: 9 })))
    const [top, bottom, small] = scene.objects
    assert.deepEqual(snapshot(top), typeDefaults("top"))
    assert.deepEqual(snapshot(bottom), typeDefaults("bottom"))
    assert.deepEqual(snapshot(small), typeDefaults("small"))
  })

  test("clipHoles from the file wins over the type", async () => {
    const [small, top] = await open([{ type: "small", clipHoles: true }, { clipHoles: false }])
    assert.equal(small.clipHoles, true)
    assert.equal(top.clipHoles, false)
  })

  test("a single word line has no group", async () => {
    const [object] = await open([{ text: "solo" }])
    assert.equal(object.group, null)
  })

  test("words share a group and take the line's settings", async () => {
    const [a, b, c] = await open([{ type: "bottom", border: 3, words: [{ text: "a" }, { text: "b", spaceBefore: false }] }, { words: [{ text: "c" }] }])
    assert.notEqual(a.group, null)
    assert.equal(a.group, b.group)
    assert.notEqual(c.group, a.group)
    assert.equal(a.type, "bottom")
    assert.equal(b.type, "bottom")
    assert.equal(b.border, 3)
    assert.equal(b.fade, true)
    assert.equal(a.spaceBefore, true)
    assert.equal(b.spaceBefore, false)
  })

  test("a word's setting wins over the line's", async () => {
    const [a, b] = await open([{ texture: "line", words: [{ text: "a" }, { text: "b", texture: "word" }] }])
    assert.equal(a.texture, "line")
    assert.equal(b.texture, "word")
  })

  test("unknown settings are ignored", async () => {
    const [object] = await open([{ text: "hi", notARealSetting: 5 }])
    assert.equal("notARealSetting" in object, false)
    assert.equal(object.text, "hi")
  })

  test("a tileable from before version 2 keeps restarting on each character", async () => {
    await openTitle(fileOf(title([{ text: "old", textureSource: "tileable" }, { words: [{ text: "a", textureSource: "tileable" }, { text: "b" }] }, { text: "plain" }])))
    assert.deepEqual(scene.objects.map(object => object.tileablePerCharacter), [true, true, false, false])
    await openTitle(fileOf({ format: "minecraft-title", lines: [{ text: "no version", textureSource: "tileable" }] }))
    assert.equal(scene.objects[0].tileablePerCharacter, true)
  })

  test("a match from before version 3 moves its solved scale off the X slider", async () => {
    await openTitle(fileOf(title([{ text: "a", hidden: true }, { text: "b", matchWidth: 0, scaleX: 2, scaleY: 3 }], { version: 2 })))
    const [, line] = scene.objects
    assert.equal(line.matchScale, 2)
    assert.equal(line.scaleX, 1)
    assert.equal(line.scaleY, 3)
    assert.equal(line.matchScaleY, false)
  })

  test("a linked match from before version 3 becomes matching Y too, at the same size", async () => {
    await openTitle(fileOf(title([{ text: "a", hidden: true }, { text: "b", matchWidth: 0, linkScale: 1.5, scaleX: 2, scaleY: 3 }], { version: 2 })))
    const [, line] = scene.objects
    assert.equal(line.matchScale, 2)
    assert.equal(line.matchScaleY, true)
    assert.equal(line.scaleX, 1)
    assert.equal(line.scaleY, 1.5)
    assert.equal(line.linkScale, null)
  })

  test("a scale with no match from before version 3 stays on the slider", async () => {
    await openTitle(fileOf(title([{ text: "a", scaleX: 2, linkScale: 1.5 }], { version: 2 })))
    assert.equal(scene.objects[0].scaleX, 2)
    assert.equal(scene.objects[0].linkScale, 1.5)
    assert.equal(scene.objects[0].matchScale, 1)
  })

  test("block serif from before version 4 keeps its letter gaps now its cells are tight", async () => {
    await openTitle(fileOf(title([{ text: "a", font: "block-serif", spacing: -2 }, { text: "b", font: "block-serif" }, { type: "small", text: "c", font: "block-serif" }, { text: "d", spacing: -2 }], { version: 3 })))
    assert.deepEqual(scene.objects.map(object => object.spacing), [0, 2, 4, -2])
  })

  test("block serif from version 4 keeps its spacing", async () => {
    await openTitle(fileOf(title([{ text: "a", font: "block-serif", spacing: -2 }], { version: 4 })))
    assert.equal(scene.objects[0].spacing, -2)
  })

  test("depth from before version 5 stays anchored at the front", async () => {
    await openTitle(fileOf(title([{ text: "a", depth: 30 }, { type: "small", text: "b", wordDepth: 10 }, { type: "small", words: [{ text: "c" }, { text: "d", wordDepth: 12 }] }, { type: "bottom", text: "e", depth: 30 }, { text: "f" }, { type: "small", text: "g" }], { version: 4 })))
    assert.deepEqual(scene.objects.map(object => object.depthAnchor), ["front", "front", "front", "front", "front", "back", "middle"])
  })

  test("twist anchors open as centres", async () => {
    await openTitle(fileOf(title([{ text: "a", twistRibbon: 20, twistRibbonAnchor: "left", twistDoor: 30, twistDoorAnchor: "right" }, { text: "b", twistRibbon: 20, twistRibbonAnchor: "centre", twistRibbonMirror: true }], { version: 5 })))
    assert.deepEqual(scene.objects.map(object => [object.twistRibbonCentre, object.twistRibbonMirror, object.twistDoorCentre, object.twistDoorSame]), [[0, false, 100, true], [50, true, 50, false]])
    assert.ok(scene.objects.every(object => !("twistRibbonAnchor" in object) && !("twistDoorAnchor" in object)))
  })

  test("a door twist from before rolling keeps turning its characters in place", async () => {
    await openTitle(fileOf(title([{ text: "a", twistDoor: 30 }, { text: "b", twistRibbon: 20 }, { text: "c", twistDoor: 30, twistDoorRoll: true }], { version: 5 })))
    assert.deepEqual(scene.objects.map(object => object.twistDoorRoll), [false, true, true])
  })

  test("a fan opens with its settings, and older files open with no fan", async () => {
    await openTitle(fileOf(title([{ text: "a", twistFan: -30, twistFanCentre: 25, twistFanRoll: false }, { text: "b", twistRibbon: 20 }], { version: 7 })))
    assert.deepEqual(scene.objects.map(object => [object.twistFan, object.twistFanCentre, object.twistFanRoll]), [[-30, 25, false], [0, 50, true]])
    const saved = await save()
    assert.deepEqual(saved.lines, [{ text: "a", twistFan: -30, twistFanCentre: 25, twistFanRoll: false }, { text: "b", twistRibbon: 20 }])
  })

  test("a door twist saved now rolls unless it says otherwise", async () => {
    await openTitle(fileOf(title([{ text: "a", twistDoor: 30 }, { text: "b", twistDoor: 30, twistDoorRoll: false }], { version: 6 })))
    assert.deepEqual(scene.objects.map(object => object.twistDoorRoll), [true, false])
  })

  test("an inverted wave from version 6 becomes a wave turned upside down", async () => {
    const inverted = { overlay: "wave_inverted", source: "premade", blend: "source-over", opacity: 100 }
    await openTitle(fileOf(title([{ text: "a", overlays: [inverted, { ...inverted, overlay: "wave", level: 30 }] }, { text: "b", words: [{ text: "b", overlays: [{ ...inverted, level: 30 }] }] }], { version: 6 })))
    assert.deepEqual(scene.objects[0].overlays.map(layer => [layer.overlay, layer.angle, layer.level]), [["wave", 180, 55], ["wave", undefined, 30]])
    assert.deepEqual(scene.objects[1].overlays.map(layer => [layer.overlay, layer.angle, layer.level]), [["wave", 180, 70]])
  })

  test("a wave from version 6 keeps the randomness it had by default", async () => {
    const wave = { overlay: "wave", source: "premade", blend: "source-over", opacity: 100 }
    await openTitle(fileOf(title([{ text: "a", overlays: [wave, { ...wave, randomness: 20 }, { ...wave, overlay: "wave_inverted" }] }], { version: 6 })))
    assert.deepEqual(scene.objects[0].overlays.map(layer => layer.randomness), [60, 20, 60])
  })

  test("a wave saved now starts with no randomness", async () => {
    await openTitle(fileOf(title([{ text: "a", overlays: [{ overlay: "wave", source: "premade", blend: "source-over", opacity: 100 }] }], { version: 7 })))
    assert.equal(scene.objects[0].overlays[0].randomness, undefined)
  })

  test("a match from version 7 keeps matching the widest part, a new one matches the bottom edge", async () => {
    await openTitle(fileOf(title([{ text: "a" }, { text: "b", matchWidth: 0 }, { text: "c", matchWidth: 0, matchBottom: true }], { version: 7 })))
    assert.deepEqual(scene.objects.map(object => object.matchBottom), [true, false, true])
    await openTitle(fileOf(title([{ text: "a" }, { text: "b", matchWidth: 0 }], { version: 8 })))
    assert.equal(scene.objects[1].matchBottom, true)
  })

  test("edition fades from version 8 keep their old 75 amount on every layer", async () => {
    await openTitle(fileOf(title([{ type: "small", text: "a", separateColour: true, layerSettings: [{}, { sideFade: 10 }] }], { version: 8 })))
    assert.deepEqual(scene.objects[0].layerSettings.map(layer => [layer.internalFade, layer.sideFade]), [[75, 75], [75, 10]])
  })

  test("edition fades from version 8 keep their old 75 amount", async () => {
    await openTitle(fileOf(title([{ type: "small", text: "a", fadeInternal: true, fadeSides: true }, { type: "small", text: "b", internalFade: 20, fadeSides: true }, { text: "c", fadeSides: true }], { version: 8 })))
    assert.deepEqual(scene.objects.map(object => [object.internalFade, object.sideFade]), [[75, 75], [20, 75], [0, 0]])
    await openTitle(fileOf(title([{ type: "small", text: "a", fadeInternal: true, fadeSides: true }], { version: 9 })))
    assert.deepEqual([scene.objects[0].internalFade, scene.objects[0].sideFade], [0, 0])
  })

  test("update text from version 9 stores the extra depth it used to get", async () => {
    await openTitle(fileOf(title([{ type: "bottom", text: "a" }, { type: "bottom", text: "b", depth: -20, words: [{ text: "b" }, { text: "c", wordDepth: 10 }] }, { type: "bottom", text: "d", font: "minecraft-gui" }, { type: "bottom", text: "e", font: "supplementaries", depth: 6 }, { text: "f", depth: 30 }], { version: 9 })))
    assert.deepEqual(scene.objects.map(object => [object.depth, object.wordDepth]), [[52, null], [10, null], [10, 40], [22, null], [6, null], [30, null]])
    await openTitle(fileOf(title([{ type: "bottom", text: "a", depth: 22 }], { version: 10 })))
    assert.equal(scene.objects[0].depth, 22)
  })

  test("update text in a flat custom font from version 9 keeps its depth", () => {
    const customFont = flat => ({ kind: "json", data: `data:application/json;base64,${btoa(JSON.stringify({ flat }))}` })
    assert.equal(upgradeLine({ type: "bottom", customFont: customFont(true) }, 9).depth, 22)
    assert.equal(upgradeLine({ type: "bottom", customFont: customFont(false), depth: 4 }, 9).depth, 34)
  })

  test("the creeper face from version 10 becomes the Creeper A alternate", () => {
    assert.deepEqual(upgradeLine({ text: "a", creeperFace: false }, 10), { text: "a", alternates: { "Creeper A": false } })
    assert.deepEqual(upgradeLine({ type: "bottom", text: "a", creeperFace: true, words: [{ text: "a" }, { text: "b", creeperFace: false }] }, 10), { type: "bottom", text: "a", alternates: { "Creeper A": true }, words: [{ text: "a" }, { text: "b", alternates: { "Creeper A": false } }] })
    assert.deepEqual(upgradeLine({ text: "a" }, 10), { text: "a" })
    assert.deepEqual(upgradeLine({ text: "a", creeperFace: false }, 11), { text: "a", creeperFace: false })
  })

  test("simlish from version 10 keeps its a without the creeper face", () => {
    assert.deepEqual(upgradeLine({ text: "a", font: "minecraft-ten-simlish" }, 10).alternates, { "Creeper A": false })
  })

  test("minecraft ten v2 from version 10 becomes minecraft ten with every version 2 character on", () => {
    const upgraded = upgradeLine({ text: "a", font: "minecraft-ten-v2", creeperFace: false }, 10)
    assert.equal(upgraded.font, "minecraft-ten")
    assert.deepEqual(upgraded.alternates, { "Creeper A": false, "Version 2 C": true, "Version 2 E": true, "Version 2 F": true, "Version 2 N": true, "Version 2 3": true, "Version 2 4": true, "Version 2 &": true, "Version 2 ?": true, "Version 2 -": true, "Version 2 _": true })
  })

  test("depth from version 5 uses each type's anchor", async () => {
    await openTitle(fileOf(title([{ text: "a", depth: 30 }, { type: "small", text: "b", depth: 30 }], { version: 5 })))
    assert.deepEqual(scene.objects.map(object => object.depthAnchor), ["back", "middle"])
  })

  test("a version 3 match keeps its sliders", async () => {
    await openTitle(fileOf(title([{ text: "a", hidden: true }, { text: "b", matchWidth: 0, scaleX: 2, linkScale: 1.5 }], { version: 3 })))
    const [, line] = scene.objects
    assert.equal(line.scaleX, 2)
    assert.equal(line.linkScale, 1.5)
    assert.equal(line.matchScale, 1)
  })

  test("a tileable from version 2 keeps its own setting", async () => {
    await openTitle(fileOf(title([{ text: "new", textureSource: "tileable" }], { version: 2 })))
    assert.equal(scene.objects[0].tileablePerCharacter, false)
  })

  test("an old title's own per character setting is not overwritten", async () => {
    await openTitle(fileOf(title([{ text: "own", textureSource: "tileable", tileablePerCharacter: false }])))
    assert.equal(scene.objects[0].tileablePerCharacter, false)
  })

  test("a file without a version or from an older one opens", async () => {
    await openTitle(fileOf({ format: "minecraft-title", lines: [{ text: "no version" }] }))
    assert.equal(scene.objects[0].text, "no version")
    await openTitle(fileOf(title([{ text: "older" }], { version: 0 })))
    assert.equal(scene.objects[0].text, "older")
    assert.equal(fileError.value, null)
  })

  test("objects get new unique ids and keep their textures", async () => {
    const before = scene.objects[0].id
    const objects = await open([{ text: "a" }, { words: [{ text: "b" }, { text: "c" }] }])
    const ids = objects.map(object => object.id)
    assert.equal(new Set(ids).size, 3)
    assert.equal(ids.includes(before), false)
    assert.ok(objects.every(object => keepTexture.has(object)))
  })

  test("selects the first object and clears the group selection", async () => {
    const group = createObject({ group: 9 })
    setScene(group, createObject({ group: 9 }))
    scene.selected = group.id
    scene.selectedGroup = 9
    const [first] = await open([{ text: "a" }, { text: "b" }])
    assert.equal(scene.selected, first.id)
    assert.equal(scene.selectedGroup, null)
  })

  test("clears an earlier error", async () => {
    fileError.value = "old"
    await openTitle(fileOf(title([{}])))
    assert.equal(fileError.value, null)
  })

  test("declining the allow check leaves the scene alone", async () => {
    const before = scene.objects[0]
    fileError.value = "old"
    await openTitle(fileOf(title([{ text: "new" }])), () => false)
    assert.equal(scene.objects.length, 1)
    assert.equal(scene.objects[0], before)
    assert.equal(fileError.value, "old")
  })
})

describe("rejected files", () => {
  const CASES = [
    ["invalid JSON", "{ nope", "Couldn't open test.mctitle: this isn't a Minecraft title file"],
    ["a JSON null", "null", "Couldn't open test.mctitle: this isn't a Minecraft title file"],
    ["another format", { format: "something-else", version: 1, lines: [{}] }, "Couldn't open test.mctitle: this isn't a Minecraft title file"],
    ["no format", { version: 1, lines: [{}] }, "Couldn't open test.mctitle: this isn't a Minecraft title file"],
    ["a newer version", title([{}], { version: 12 }), "Couldn't open test.mctitle: it was saved by a newer version of the generator (format 12)"],
    ["no lines key", { format: "minecraft-title", version: 1 }, "Couldn't open test.mctitle: it has no text in it"],
    ["empty lines", title([]), "Couldn't open test.mctitle: it has no text in it"],
    ["lines that are not a list", title("words"), "Couldn't open test.mctitle: it has no text in it"],
    ["a matchWidth past the end", title([{}, { matchWidth: 2 }]), "Couldn't open test.mctitle: a line matches the width of line 2, which doesn't exist"],
    ["a negative matchWidth", title([{ matchWidth: -1 }]), "Couldn't open test.mctitle: a line matches the width of line -1, which doesn't exist"],
    ["a matchWidth between two lines", title([{}, { matchWidth: 0.5 }]), "Couldn't open test.mctitle: a line matches the width of line 0.5, which doesn't exist"],
    ["a shape used as a word", title([{ words: [{ text: "a" }, { shape: "heart" }] }]), "Couldn't open test.mctitle: a shape is used as a word in a line"],
    ["a line matching itself", title([{}, { matchWidth: 1 }]), "Couldn't open test.mctitle: line 1 matches its own width"],
    ["two lines matching each other", title([{ matchWidth: 1 }, { matchWidth: 0 }]), "Couldn't open test.mctitle: line 0 matches its own width"],
    ["a longer loop", title([{ matchWidth: 1 }, { matchWidth: 2 }, { matchWidth: 0 }]), "Couldn't open test.mctitle: line 0 matches its own width"],
    ["a line leading into a loop", title([{ matchWidth: 1 }, { matchWidth: 2 }, { matchWidth: 1 }]), "Couldn't open test.mctitle: line 0 matches its own width"],
    ["empty words", title([{ words: [] }]), "Couldn't open test.mctitle: a line has no words in it"],
    ["words that are not a list", title([{ words: "hello" }]), "Couldn't open test.mctitle: a line has no words in it"],
    ["a texture image that isn't embedded", title([{ textureSource: "custom", customTexture: "https://example.com/a.png" }]), "Couldn't open test.mctitle: it has a texture image that isn't embedded in it"],
    ["a custom font that isn't embedded", title([{ font: "custom-abc", customFont: { kind: "outline", data: "https://example.com/a.ttf" } }]), "Couldn't open test.mctitle: it has a custom font that isn't embedded in it"]
  ]

  for (const [name, content, message] of CASES) {
    test(`${name} shows an error and changes nothing`, async () => {
      const before = scene.objects[0]
      let asked = 0
      await openTitle(fileOf(content), () => {
        asked++
        return true
      })
      assert.equal(fileError.value, message)
      assert.equal(asked, 0)
      assert.equal(scene.objects.length, 1)
      assert.equal(scene.objects[0], before)
    })
  }

  test("the error names the file", async () => {
    await openTitle(fileOf("nope", "my title.mctitle"))
    assert.equal(fileError.value, "Couldn't open my title.mctitle: this isn't a Minecraft title file")
  })

  test("a matchWidth of zero is not treated as missing", async () => {
    await openTitle(fileOf(title([{}, { matchWidth: 0 }])))
    assert.equal(fileError.value, null)
    assert.equal(scene.objects[1].matchWidth, scene.objects[0].id)
  })
})

describe("saving then reopening", () => {
  function richScene() {
    const first = make("top", { text: "Minecraft", texture: "cracked", textureVariant: "old", hue: 20, font: "other-font", rowSpacing: 3, rotationX: 10, translateY: -4, kerning: false, terminators: true })
    const words = { group: 11, row: 1, depth: 30, matchWidth: first.id, scaleY: 1.4, arcMode: "move", arcMove: 12 }
    const a = make("bottom", { ...words, text: "update", texture: "fired", overlayMode: "custom", overlays: [{ ...LAYER, overlay: "dust", opacity: 50 }], wordScaleX: 1.2, wordDepth: 10 })
    const b = make("bottom", { ...words, text: "two", spaceBefore: false, texture: "gold", edgeOverlayMode: "custom", edgeOverlays: [{ ...LAYER, overlay: "rim", size: 2 }], wordArcMode: "move", wordArcMove: 4 })
    const hidden = make("small", { text: "edition", hidden: true, textureSource: "gradient", stops: [{ colour: "#000000", position: 10 }, { colour: "#FFFFFF", position: 90 }], smooth: false, gradientAngle: 45, disableFontOverlay: true, scaleX: 1.25, clipHoles: true, arcMode: "move", arcMove: 7, arcGradient: true })
    const last = make("top", { text: "end", textureSource: "tileable", tileable: "dirt", tileableVariant: "coarse", tileableScale: 4, tileableXOffset: 3, matchWidth: hidden.id, scaleX: 1.5, linkScale: 2, scaleY: 3, internalFaces: true, internalFade: 40, customInternal: true, internalColour: "#111111", sideFaces: true, fadeSides: false, customEdge: true, edgeColour: "#222222", fade: true, outerFade: 25, arcTop: 6 })
    return [first, a, b, hidden, last]
  }

  test("gives back the same title", async () => {
    setScene(...richScene())
    const before = normalised()
    await openTitle(fileOf(await save()))
    assert.equal(fileError.value, null)
    assert.deepEqual(normalised(), before)
  })

  test("saving again writes the same file", async () => {
    setScene(...richScene())
    const first = await save()
    await openTitle(fileOf(first))
    assert.deepEqual(await save(), first)
  })

  test("keeps uploaded textures and fonts", async () => {
    const customFont = { kind: "ascii", fileName: "ascii.png", data: "data:image/png;base64,AAAA", height: 40, lowercase: false }
    setScene(make("top", { text: "upload", font: "custom-abc", customFont, textureSource: "custom", customTexture: "data:image/png;base64,BBBB", customTextureMode: "tileable", tileableScale: 3 }))
    await openTitle(fileOf(await save()))
    assert.equal(fileError.value, null)
    const [object] = scene.objects
    assert.deepEqual([object.font, object.customFont, object.customTexture, object.customTextureMode, object.tileableScale], ["custom-abc", customFont, "data:image/png;base64,BBBB", "tileable", 3])
  })

  test("an uploaded font that isn't in use isn't saved", async () => {
    setScene(make("top", { text: "plain", customFont: { kind: "ascii", fileName: "ascii.png", data: "data:image/png;base64,AAAA", height: 40, lowercase: false } }))
    assert.equal(JSON.stringify(await save()).includes("customFont"), false)
  })

  test("settings that were not saved go back to their defaults", async () => {
    setScene(make("top", { textureSource: "gradient", texture: "lost", borderColour: "#111111" }))
    await openTitle(fileOf(await save()))
    assert.equal(scene.objects[0].texture, null)
    assert.equal(scene.objects[0].borderColour, "#000000")
  })
})

describe("saveTitle", () => {
  test("downloads the title under its file name", async () => {
    setScene(make("top", { text: "Hello World" }))
    await save()
    const last = downloads[downloads.length - 1]
    assert.equal(last.name, "hello_world.mctitle")
    assert.equal(last.href, `blob:title-${blobs.length}`)
    assert.equal(blobs[blobs.length - 1].type, "application/json")
  })

  test("clears an earlier error and never reaches the network", async () => {
    fileError.value = "old"
    await save()
    assert.equal(fileError.value, null)
    assert.equal(fetchCalls, 0)
  })
})

describe("resetTitle", () => {
  test("goes back to one default object", () => {
    setScene(make("top", { text: "a" }), make("top", { text: "b" }))
    fileError.value = "old"
    resetTitle()
    assert.equal(scene.objects.length, 1)
    assert.equal(scene.objects[0].text, "Minecraft")
    assert.equal(scene.selected, scene.objects[0].id)
    assert.equal(scene.selectedGroup, null)
    assert.equal(fileError.value, null)
  })
})

describe("isDefaultTitle", () => {
  const list = { primary: "cracked", secondary: "fired", textures: { flat: {}, cracked: {}, fired: {} } }
  const font = { depth: 30, border: 4, characterSpacing: 1 }

  function loaded(values = {}) {
    const object = createObject({ texture: "cracked", depth: 30, border: 4, spacing: 1, ...values })
    runtime[object.id] = { list, font }
    setScene(object)
    return object
  }

  test("is true for the untouched default with the font's values", () => {
    loaded()
    assert.equal(isDefaultTitle(), true)
  })

  test("is false once a setting is changed", () => {
    loaded({ hue: 10 })
    assert.equal(isDefaultTitle(), false)
  })

  test("is false for a different texture", () => {
    loaded({ texture: "fired" })
    assert.equal(isDefaultTitle(), false)
  })

  test("is false with more than one object", () => {
    const object = loaded()
    setScene(object, createObject())
    assert.equal(isDefaultTitle(), false)
  })

  test("is false before the font has loaded", () => {
    setScene(createObject({ texture: "cracked" }))
    assert.equal(isDefaultTitle(), false)
  })
})

describe("words that set matchWidth", () => {
  test("are rejected even when they point at their own line", async () => {
    setScene(createObject({ text: "kept" }))
    await openTitle(fileOf(title([{ words: [{ text: "a", matchWidth: 0 }] }])))
    assert.equal(fileError.value, "Couldn't open test.mctitle: a word sets matchWidth, which only a line can have")
    assert.equal(scene.objects[0].text, "kept")
  })

  test("are rejected when they point at a missing line", async () => {
    await openTitle(fileOf(title([{ words: [{ matchWidth: 5 }] }])))
    assert.equal(fileError.value, "Couldn't open test.mctitle: a word sets matchWidth, which only a line can have")
  })

  test("a line that sets it for its words still opens", async () => {
    await open([{ text: "top" }, { matchWidth: 0, words: [{ text: "a" }, { text: "b" }] }])
    assert.equal(scene.objects[1].matchWidth, scene.objects[0].id)
    assert.equal(scene.objects[2].matchWidth, scene.objects[0].id)
  })
})

describe("saving with no text", () => {
  test("writes no file", () => {
    setScene()
    const before = downloads.length
    saveTitle()
    assert.equal(downloads.length, before)
  })
})
