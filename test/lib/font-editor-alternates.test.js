import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { alternateKey, fontAlternates } from "#lib/font/alternates.js"
import { CREEPER } from "#lib/font/order.js"
import { parseMask } from "#lib/font/sheetParse.js"
import { addAlternate, addCreeper, alternateProblem, changeAlternate, removeAlternate } from "#lib/font/editor/alternates.js"
import { charactersOf, keyLabel, keyName, plainCharacters, setLetterCase } from "#lib/font/editor/characters.js"
import { createFont } from "#lib/font/editor/defaults.js"
import { exportJson, savedJson } from "#lib/font/editor/export.js"
import { glyphOf, rowOfY } from "#lib/font/editor/glyph.js"
import { fontFromFiles, parseFontJson } from "#lib/font/editor/import.js"
import { buildSheet, savedSheet } from "#lib/font/editor/sheet.js"
import { jsonText } from "#lib/core/jsonText.js"
import { drawn } from "../helpers/fontEditor.js"

function strokeCell(font, char, x, y) {
  return drawn(font, char, [{ x, row: rowOfY(font, glyphOf(font, char), y) }])
}

function withRound(font = createFont({ height: 8, width: 4, grid: 1 })) {
  const { font: added, key } = addAlternate(font, { name: "Round A", char: "a", default: ["bottom"] })
  return { font: strokeCell(strokeCell(added, key, 1, 1), "a", 2, 2), key }
}

describe("alternates in the editor", () => {
  test("alternates go after the characters in the sheet and stay out of the character list", () => {
    const { font, key } = withRound()
    assert.equal(key, alternateKey(0))
    assert.deepEqual(charactersOf(font).at(0), CREEPER)
    assert.deepEqual(charactersOf(font).at(-1), key)
    assert.ok(!plainCharacters(font).includes(key) && !plainCharacters(font).includes(CREEPER))
    assert.deepEqual([keyName(font, key), keyLabel(font, key), keyName(font, CREEPER), keyLabel(font, CREEPER)], ["Round A", "A", "Creeper A", "A"])
  })

  test("an alternate needs a character in the font and a name of its own", () => {
    const font = createFont()
    const inFont = char => plainCharacters(font).includes(char)
    assert.match(alternateProblem(font, { name: "x", char: "" }, null, inFont), /one character/)
    assert.match(alternateProblem(font, { name: "x", char: "ab" }, null, inFont), /one character/)
    assert.match(alternateProblem(font, { name: "x", char: "б" }, null, inFont), /Add that character/)
    assert.match(alternateProblem(font, { name: " ", char: "a" }, null, inFont), /name/)
    assert.match(alternateProblem(font, { name: "creeper a", char: "a" }, null, inFont), /already has that name/)
    assert.equal(alternateProblem(font, { name: "Creeper A", char: "a" }, CREEPER, inFont), null)
    assert.equal(alternateProblem(font, { name: "Round", char: "A" }, null, inFont), null)
  })

  test("saving writes the alternates, moves their kerning into them and keeps the sheet in order", () => {
    let { font, key } = withRound()
    font = { ...font, kerning: { [`${key}v`]: 2, av: 1 } }
    const entry = savedJson(font, () => "t")
    assert.equal(entry.order.includes(key), false)
    assert.deepEqual(entry.alternates, [{ name: "Round A", char: "a", default: ["bottom"], kerning: { 2: ["av"] } }])
    assert.deepEqual(entry.kerning, { 1: ["av"] })
    const sheet = savedSheet(font)
    const order = entry.order + key
    assert.deepEqual(parseMask(sheet.data, sheet.width, sheet.height, order, 0).list.map(cell => cell.char), ["a", key])
  })

  test("reopening a saved font brings its alternates and their kerning back", () => {
    let { font, key } = withRound()
    font = addCreeper(changeAlternate(font, key, { name: "Round" }))
    font = strokeCell(font, CREEPER, 0, 0)
    font = { ...font, kerning: { [`${key}v`]: 2, [`${CREEPER}t`]: 3 } }
    const sheet = savedSheet(font)
    const entry = parseFontJson(jsonText(savedJson(font, () => "t")))
    const restored = fontFromFiles({ sheet, json: entry })
    assert.deepEqual(restored.alternates, [{ key: CREEPER, name: "Creeper A", char: "a", default: ["top"] }, { key, name: "Round", char: "a", default: ["bottom"] }])
    assert.deepEqual(restored.kerning, { [`${CREEPER}t`]: 3, [`${key}v`]: 2 })
    assert.deepEqual(restored.glyphs[key].rows, font.glyphs[key].rows)
  })

  test("a default creeper is left to the order, a changed one is written out", () => {
    const font = strokeCell(createFont({ height: 8, width: 4, grid: 1 }), CREEPER, 0, 0)
    assert.equal(exportJson(font, "").alternates, undefined)
    const renamed = changeAlternate(font, CREEPER, { default: [] })
    assert.deepEqual(exportJson(renamed, "").alternates, [{ name: "Creeper A", char: "a", glyph: CREEPER }])
  })

  test("the saved font draws the same alternates the generator reads", () => {
    const { font, key } = withRound()
    const entry = savedJson(font, () => "t")
    const glyphs = { a: { width: 3 }, [alternateKey(0)]: { width: 3 } }
    assert.deepEqual(fontAlternates(entry, glyphs).alternates.map(alternate => [alternate.name, alternate.char, alternate.key]), [["Round A", "a", key]])
  })

  test("removing an alternate takes its drawing and kerning, and the rest keep their place", () => {
    let { font, key } = withRound()
    const second = addAlternate(font, { name: "Tall A", char: "a" })
    font = { ...second.font, kerning: { [`${key}v`]: 2, [`${second.key}v`]: 1 } }
    font = removeAlternate(font, key)
    assert.deepEqual(font.alternates.map(alternate => alternate.name), ["Creeper A", "Tall A"])
    assert.ok(!font.glyphs[key])
    assert.deepEqual(font.kerning, { [`${second.key}v`]: 1 })
    assert.equal(addAlternate(font, { name: "Next", char: "b" }).key, key)
  })

  test("switching letter case moves each alternate onto the matching letter", () => {
    const { font } = withRound()
    const both = setLetterCase(font, "both")
    assert.deepEqual(both.alternates.map(alternate => alternate.char), ["A", "A"])
    assert.deepEqual(setLetterCase(both, "lower").alternates.map(alternate => alternate.char), ["a", "a"])
  })

  test("an alternate on its own glyph stays on that glyph and out of the character list", () => {
    const font = fontFromFiles({ json: { order: "abcŧ", alternates: [{ name: "Creeper A", char: "a", glyph: "ŧ", default: ["top"] }] } })
    assert.deepEqual(font.alternates.map(alternate => alternate.key), ["ŧ"])
    assert.ok(!plainCharacters(font).includes("ŧ") && charactersOf(font).at(-1) === "ŧ")
    const json = exportJson(font, "")
    assert.ok(json.order.includes("ŧ"))
    assert.deepEqual(json.alternates, [{ name: "Creeper A", char: "a", glyph: "ŧ", default: ["top"] }])
    assert.ok(!charactersOf(removeAlternate(font, "ŧ")).includes("ŧ"))
  })

  test("a sheet with alternates and no JSON for them opens as plain characters", () => {
    const { font } = withRound()
    const opened = fontFromFiles({ sheet: buildSheet({ ...font, alternates: [] }) })
    assert.deepEqual(opened.alternates, [])
  })
})
