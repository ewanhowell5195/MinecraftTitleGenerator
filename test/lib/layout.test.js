import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { SPACE, fontSpace, fontTerminatorSpace, layout, lineLayout, thumbnailItem, thumbnailItems } from "#lib/geometry/layout.js"

const SMILE = "\u{1F633}"
const QUOTE = "\u{1F629}"
const OPEN = "┫"
const CLOSE = "┣"

function glyphOf(char, { width = 4, height = 2, advance = 6, originX = 1, mask } = {}) {
  return { char, width, height, advance, originX, bottom: 0, top: height, mask: mask ?? new Uint8Array(width * height).fill(1) }
}

function fontOf(chars, extra = {}) {
  return { glyphs: Object.fromEntries(Array.from(chars, char => [char, glyphOf(char)])), kerning: {}, ...extra }
}

function withGlyphs(font, glyphs) {
  return { ...font, glyphs: { ...font.glyphs, ...glyphs } }
}

function charsOf(placed) {
  return placed.map(item => item.glyph.char)
}

function xsOf(placed) {
  return placed.map(item => item.x)
}

describe("thumbnailItem", () => {
  const terminated = fontOf(`ab ${OPEN}${CLOSE}`, { terminatorSpace: true })

  test("is the first letter of plain text", () => {
    assert.equal(thumbnailItem(layout(fontOf("ab"), "ba", {})).glyph.char, "b")
  })

  test("skips the opening terminator", () => {
    assert.equal(thumbnailItem(layout(fontOf(`ab${OPEN}${CLOSE}`), "ba", { terminators: true })).glyph.char, "b")
  })

  test("skips the space glyph after a terminator", () => {
    assert.equal(thumbnailItem(layout(terminated, "ba", { terminators: true })).glyph.char, "b")
  })

  test("skips a space filler", () => {
    const font = withGlyphs(fontOf("a "), { a: glyphOf("a", { width: 2, advance: 5, originX: 0 }), " ": glyphOf(" ", { width: 3, advance: 3, originX: 0 }) })
    const placed = [{ glyph: { ...font.glyphs[" "], fill: true } }].concat(layout(font, "a", {}))
    assert.equal(thumbnailItem(placed).glyph.char, "a")
  })

  test("reads the character out of a glyph's line key", () => {
    const keyed = char => ({ glyph: { char: `${char}\u0000${0}` } })
    assert.equal(thumbnailItem([keyed(OPEN), keyed(" "), keyed("z"), keyed(CLOSE)]).glyph.char, "z\u00000")
  })

  test("is nothing when only terminators and spaces are placed", () => {
    assert.equal(thumbnailItem([{ glyph: { char: OPEN } }, { glyph: { char: " " } }, { glyph: { char: CLOSE } }]), undefined)
  })

  test("a word's first letter is used when an earlier word owns the space", () => {
    const placed = lineLayout(terminated, [{ text: "a", space: false }, { text: "b", space: true }], { terminators: true })
    assert.equal(thumbnailItem(placed.filter(item => item.word === 1)).glyph.char, "b")
  })
})

describe("thumbnailItems", () => {
  test("is only the first letter on a normal font", () => {
    assert.deepEqual(charsOf(thumbnailItems(fontOf("ab"), layout(fontOf("ab"), "ba", {}))), ["b"])
  })

  test("leaves out terminators a font does not force", () => {
    const font = fontOf(`ab${OPEN}${CLOSE}`)
    assert.deepEqual(charsOf(thumbnailItems(font, layout(font, "ba", { terminators: true }))), ["b"])
  })

  test("wraps the first letter in forced terminators", () => {
    const font = fontOf(`ab${OPEN}${CLOSE}`, { forcedTerminators: true })
    assert.deepEqual(charsOf(thumbnailItems(font, layout(font, "ba", {}))), [OPEN, "b", CLOSE])
  })

  test("moves the closing terminator up to the first letter", () => {
    const font = fontOf(`ab${OPEN}${CLOSE}`, { forcedTerminators: true })
    const placed = layout(font, "bab", {})
    const single = layout(font, "b", {})
    assert.deepEqual(xsOf(thumbnailItems(font, placed)), xsOf(single))
  })

  test("is empty when there is nothing but terminators", () => {
    const font = fontOf(`${OPEN}${CLOSE}`, { forcedTerminators: true })
    assert.deepEqual(thumbnailItems(font, [{ glyph: { char: OPEN } }, { glyph: { char: CLOSE } }]), [])
  })
})

describe("layout positions", () => {
  test("advances the pen and offsets each glyph by its origin", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "aaa", {})), [1, 7, 13])
  })

  test("returns nothing for empty or blank text", () => {
    assert.deepEqual(layout(fontOf("a"), "", {}), [])
    assert.deepEqual(layout(fontOf("a"), "   ", {}), [])
  })

  test("trims surrounding whitespace", () => {
    const placed = layout(fontOf("a"), "  a  ", {})
    assert.deepEqual(xsOf(placed), [1])
    assert.equal(placed[0].spaces, 0)
  })

  test("characters without a glyph take no room", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a?b", {})), [1, 7])
  })

  test("a zero width glyph advances the pen but is not placed", () => {
    const font = withGlyphs(fontOf("a"), { ".": glyphOf(".", { width: 0, height: 0, advance: 4, originX: 0 }) })
    const placed = layout(font, "a.a", {})
    assert.deepEqual(charsOf(placed), ["a", "a"])
    assert.deepEqual(xsOf(placed), [1, 11])
  })
})

describe("layout text normalising", () => {
  test("lower cases text", () => {
    assert.deepEqual(charsOf(layout(fontOf("bc"), "BbC", {})), ["b", "b", "c"])
  })

  test("capital A uses its own glyph rather than the lower case one", () => {
    assert.deepEqual(charsOf(layout(fontOf("a" + SMILE), "Aa", {})), [SMILE, "a"])
  })

  test("capital A is dropped when the font has no glyph for it", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "Aa", {})), [1])
  })

  test("a quote at the start of a word becomes the opening quote", () => {
    assert.deepEqual(charsOf(layout(fontOf("a'" + QUOTE), "'a", {})), [QUOTE, "a"])
  })

  test("a quote after whitespace becomes the opening quote", () => {
    assert.deepEqual(charsOf(layout(fontOf("ab'" + QUOTE), "a 'b", {})), ["a", QUOTE, "b"])
  })

  test("a quote inside a word stays a plain apostrophe", () => {
    assert.deepEqual(charsOf(layout(fontOf("ab'" + QUOTE), "a'b", {})), ["a", "'", "b"])
  })

  test("double quotes become a pair of single quote glyphs", () => {
    assert.deepEqual(charsOf(layout(fontOf("a'" + QUOTE), "\"a\"", {})), [QUOTE, QUOTE, "a", "'", "'"])
  })
})

describe("alternate characters", () => {
  const CREEPER = { name: "Creeper A", char: "a", key: SMILE, default: ["top"] }
  const ALT_N = { name: "Version 2 N", char: "n", key: "\u{F0000}", default: [] }
  const font = { ...fontOf("abn" + SMILE + "\u{F0000}"), alternates: [CREEPER, ALT_N] }

  function word(text, alternates, type = "top") {
    return { text, space: false, alternates, type }
  }

  test("turns every a into the creeper face on a top line", () => {
    assert.deepEqual(charsOf(lineLayout(font, [word("banAna", {})], {})), ["b", SMILE, "n", SMILE, "n", SMILE])
  })

  test("leaves the a alone on a line type it isn't on for", () => {
    assert.deepEqual(charsOf(lineLayout(font, [word("banAna", {}, "bottom")], {})), ["b", "a", "n", "a", "n", "a"])
  })

  test("follows the word's own choices over the defaults", () => {
    assert.deepEqual(charsOf(lineLayout(font, [word("banana", { "Creeper A": false, "Version 2 N": true })], {})), ["b", "a", "\u{F0000}", "a", "\u{F0000}", "a"])
  })

  test("is set for each word", () => {
    assert.deepEqual(charsOf(lineLayout(font, [word("ba", {}), word("na", { "Creeper A": false })], {})), ["b", SMILE, "n", "a"])
  })

  test("leaves text alone for a font without alternates", () => {
    assert.deepEqual(charsOf(lineLayout(fontOf("ab"), [word("ba", {})], {})), ["b", "a"])
  })

  test("a font with both cases keeps the typed case and only swaps the alternate's own character", () => {
    const cased = { ...fontOf("AaBb" + SMILE), multicase: true, alternates: [{ ...CREEPER, char: "A" }] }
    assert.deepEqual(charsOf(lineLayout(cased, [word("BaAb", {})], {})), ["B", "a", SMILE, "b"])
    assert.deepEqual(charsOf(lineLayout(cased, [word("BaAb", { "Creeper A": false })], {})), ["B", "a", "A", "b"])
  })
})

describe("layout kerning", () => {
  test("pulls the pair together", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: 2 } }), "ab", {})), [1, 5])
  })

  test("applies when the option is true or unset", () => {
    const font = fontOf("ab", { kerning: { ab: 2 } })
    assert.deepEqual(xsOf(layout(font, "ab", { kerning: true })), [1, 5])
    assert.deepEqual(xsOf(layout(font, "ab", {})), [1, 5])
  })

  test("is ignored when turned off", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: 2 } }), "ab", { kerning: false })), [1, 7])
  })

  test("only applies to the pair in that order", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: 2 } }), "ba", {})), [1, 7])
  })

  test("a negative value pushes the pair apart", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: -3 } }), "ab", {})), [1, 10])
  })

  test("accumulates along the line", () => {
    assert.deepEqual(xsOf(layout(fontOf("a", { kerning: { aa: 1 } }), "aaa", {})), [1, 6, 11])
  })

  test("looks pairs up after normalising", () => {
    const font = fontOf("b" + SMILE, { kerning: { [`${SMILE}b`]: 2 } })
    assert.deepEqual(xsOf(layout(font, "AB", {})), [1, 5])
  })

  test("does not apply across a space", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: 3, "a ": 3, " b": 3 } }), "a b", {})), [1, 15])
  })

  test("applies across words joined with no space", () => {
    const placed = lineLayout(fontOf("ab", { kerning: { ab: 2 } }), [{ text: "a", space: false }, { text: "b", space: false }], {})
    assert.deepEqual(xsOf(placed), [1, 5])
  })

  test("counts a zero width glyph as the previous character", () => {
    const font = withGlyphs(fontOf("a", { kerning: { ".a": 1, aa: 5 } }), { ".": glyphOf(".", { width: 0, height: 0, advance: 4, originX: 0 }) })
    assert.deepEqual(xsOf(layout(font, "a.a", {})), [1, 10])
  })
})

describe("layout spacing", () => {
  test("adds to every advance", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "aaa", { spacing: 2 })), [1, 9, 17])
  })

  test("can be negative", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "aaa", { spacing: -2 })), [1, 5, 9])
  })

  test("can be fractional", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "aa", { spacing: 0.5 })), [1, 7.5])
  })

  test("combines with kerning", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { kerning: { ab: 2 } }), "ab", { spacing: 3 })), [1, 8])
  })
})

describe("layout spaces", () => {
  test("the default space width is exported for the atlas", () => {
    assert.equal(SPACE, 8)
  })

  test("uses the default width when the font sets none", () => {
    const placed = layout(fontOf("ab"), "a b", {})
    assert.deepEqual(xsOf(placed), [1, 15])
    assert.deepEqual(placed.map(item => item.spaces), [0, 1])
  })

  test("uses the font's own width", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { spaceWidth: 14 }), "a b", {})), [1, 21])
  })

  test("a font width of zero is respected", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { spaceWidth: 0 }), "a b", {})), [1, 7])
  })

  test("counts repeated spaces", () => {
    const placed = layout(fontOf("ab"), "a  b", {})
    assert.deepEqual(xsOf(placed), [1, 23])
    assert.equal(placed[1].spaces, 2)
  })

  test("a space adds its width on top of one spacing between the letters", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a b", { spacing: 4 })), [1, 19])
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a b", { spacing: -8 })), [1, 7])
  })

  test("a modelled space is spaced like any other character", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab "), "a b", { spacing: 4 })).at(-1), 21)
  })
})

describe("layout word spacing", () => {
  const modelled = withGlyphs(fontOf("ab"), { " ": glyphOf(" ", { width: 4, advance: 4, originX: 0 }) })

  test("the font's space is its drawn one, then its width, then the default", () => {
    assert.equal(fontSpace(modelled), 4)
    assert.equal(fontSpace(fontOf("a", { spaceWidth: 14 })), 14)
    assert.equal(fontSpace(fontOf("a")), SPACE)
    assert.equal(fontSpace(null), SPACE)
  })

  test("uses the font's space until it is set", () => {
    for (const font of [fontOf("ab", { spaceWidth: 14 }), fontOf("ab"), modelled]) {
      assert.deepEqual(layout(font, "a b", { spaceWidth: null }), layout(font, "a b", {}))
      assert.deepEqual(layout(font, "a b", { spaceWidth: fontSpace(font) }), layout(font, "a b", {}))
    }
  })

  test("replaces the font's space", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab", { spaceWidth: 14 }), "a b", { spaceWidth: 5 })), [1, 12])
    assert.deepEqual(xsOf(layout(fontOf("ab", { spaceWidth: 14 }), "a b", { spaceWidth: 30 })), [1, 37])
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a b", { spaceWidth: 0 })), [1, 7])
  })

  test("can be fractional", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a b", { spaceWidth: 8.5 })), [1, 15.5])
  })

  test("sets the space before a word", () => {
    assert.deepEqual(xsOf(lineLayout(fontOf("a"), [{ text: "a", space: false }, { text: "a", space: true }], { spaceWidth: 11 })), [1, 18])
  })

  test("sets every repeated space", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a  b", { spaceWidth: 10 })), [1, 27])
  })

  test("combines with character spacing", () => {
    assert.deepEqual(xsOf(layout(fontOf("ab"), "a b", { spacing: 4, spaceWidth: 11 })), [1, 22])
  })

  test("leaves the gap beside the terminators alone", () => {
    for (const width of [undefined, 3]) {
      const font = fontOf(`a${OPEN}${CLOSE}`, { terminatorSpace: true, terminatorSpaceWidth: width })
      assert.deepEqual(xsOf(layout(font, "a", { terminators: true, spaceWidth: 30 })), xsOf(layout(font, "a", { terminators: true })))
    }
  })

  test("leaves a modelled gap beside the terminators alone", () => {
    const font = withGlyphs(fontOf(`a${OPEN}${CLOSE}`, { terminatorSpace: true }), { " ": modelled.glyphs[" "] })
    assert.deepEqual(layout(font, "a", { terminators: true, spaceWidth: 30 }), layout(font, "a", { terminators: true }))
  })

  test("leaves the space between characters alone", () => {
    assert.deepEqual(xsOf(layout(fontOf("a"), "aaa", { spacing: 2, spaceWidth: 30 })), [1, 9, 17])
  })

  test("narrows a modelled space", () => {
    const placed = layout(modelled, "a a", { spaceWidth: 2 })
    assert.equal(placed.at(-1).x, 9)
    assert.deepEqual(placed.filter(item => item.glyph.crop !== undefined).map(item => [item.x, item.glyph.width, item.glyph.crop]), [[6, 1, 0], [7, 1, 3]])
    assert.equal(modelled.glyphs[" "].width, 4)
  })

  test("a modelled space can shrink to nothing", () => {
    const placed = layout(modelled, "a a", { spaceWidth: 0 })
    assert.equal(placed.at(-1).x, 7)
    assert.ok(placed.every(item => item.glyph.char !== " " || item.glyph.fill))
  })

  test("extends a modelled space", () => {
    const placed = layout(modelled, "a a", { spaceWidth: 12 })
    assert.equal(placed.at(-1).x, 19)
    assert.deepEqual(placed.filter(item => item.x >= 6 && item.x < 18).map(item => [item.x, item.glyph.width, item.glyph.crop ?? null, !!item.glyph.fill]), [[6, 2, 0, false], [8, 8, null, true], [16, 2, 2, false]])
  })

  test("keeps both ends of a modelled space and repeats its middle", () => {
    const drawn = withGlyphs(fontOf("a"), { " ": glyphOf(" ", { width: 4, height: 1, advance: 4, originX: 0, mask: new Uint8Array([1, 2, 3, 4]) }) })
    const columns = size => layout(drawn, "a ", { spaceWidth: size }).filter(item => item.x >= 6).flatMap(item => Array.from(item.glyph.mask))
    assert.deepEqual(columns(4), [1, 2, 3, 4])
    assert.deepEqual(columns(7), [1, 2, 3, 3, 3, 3, 4])
    assert.deepEqual(columns(3), [1, 2, 4])
    assert.deepEqual(columns(2), [1, 4])
    assert.deepEqual(columns(1), [1])
  })

  test("extends a trailing modelled space", () => {
    const last = layout(modelled, "a ", { spaceWidth: 12 }).at(-1)
    assert.equal(last.x + last.glyph.width, 18)
  })
})

describe("layout terminator spacing", () => {
  const ends = `a${OPEN}${CLOSE}`
  const space = glyphOf(" ", { width: 4, advance: 4, originX: 0 })
  const spaced = (font, terminatorSpace) => layout(font, "a", { terminators: true, terminatorSpace })

  test("the font's own gap is its terminator width, then its space, and none when it is off", () => {
    assert.equal(fontTerminatorSpace(fontOf(ends, { terminatorSpace: true, terminatorSpaceWidth: 3 })), 3)
    assert.equal(fontTerminatorSpace(fontOf(ends, { terminatorSpace: true, spaceWidth: 14 })), 14)
    assert.equal(fontTerminatorSpace(fontOf(ends, { terminatorSpace: true })), SPACE)
    assert.equal(fontTerminatorSpace(fontOf(ends, { terminatorSpaceWidth: 3 })), 0)
    assert.equal(fontTerminatorSpace(withGlyphs(fontOf(ends, { terminatorSpace: true, terminatorSpaceWidth: 3 }), { " ": space })), 4)
    assert.equal(fontTerminatorSpace(null), 0)
  })

  test("uses the font's gap until it is set", () => {
    const fonts = [fontOf(ends), fontOf(ends, { terminatorSpace: true }), fontOf(ends, { terminatorSpace: true, terminatorSpaceWidth: 3 }), withGlyphs(fontOf(ends, { terminatorSpace: true }), { " ": space })]
    for (const font of fonts) {
      assert.deepEqual(spaced(font, null), spaced(font, undefined))
      assert.deepEqual(spaced(font, fontTerminatorSpace(font)), spaced(font, undefined))
    }
  })

  test("sets the gap either side", () => {
    for (const font of [fontOf(ends), fontOf(ends, { terminatorSpace: true, terminatorSpaceWidth: 3 })]) {
      assert.deepEqual(xsOf(spaced(font, 5)), [1, 12, 23])
      assert.deepEqual(xsOf(spaced(font, 0.5)), [1, 7.5, 14])
      assert.deepEqual(xsOf(spaced(font, 0)), [1, 7, 13])
    }
  })

  test("leaves the spaces between words alone", () => {
    const gaps = terminatorSpace => {
      const placed = layout(fontOf(ends), "a a", { terminators: true, terminatorSpace })
      return placed[2].x - placed[1].x
    }
    assert.equal(gaps(20), gaps(0))
  })

  test("resizes a modelled gap and can remove it", () => {
    const font = withGlyphs(fontOf(ends, { terminatorSpace: true }), { " ": space })
    assert.equal(spaced(font, 10).at(-1).x, spaced(font, 4).at(-1).x + 12)
    assert.deepEqual(charsOf(spaced(font, 0)).filter(char => char !== " "), [OPEN, "a", CLOSE])
    assert.ok(spaced(font, 0).every(item => item.glyph.char !== " " || item.glyph.fill))
  })

  test("does nothing without terminators", () => {
    assert.deepEqual(layout(fontOf(ends), "a", { terminatorSpace: 20 }), layout(fontOf(ends), "a", {}))
  })
})

describe("lineLayout words", () => {
  test("tags glyphs with their word index", () => {
    const placed = lineLayout(fontOf("ab"), [{ text: "aa", space: false }, { text: "b", space: true }], {})
    assert.deepEqual(placed.map(item => item.word), [0, 0, 1])
  })

  test("adds a space only where the word asks for one", () => {
    const words = [{ text: "a", space: false }, { text: "a", space: true }, { text: "a", space: false }]
    assert.deepEqual(xsOf(lineLayout(fontOf("a"), words, {})), [1, 15, 21])
  })

  test("ignores a space before the first word", () => {
    assert.deepEqual(xsOf(lineLayout(fontOf("a"), [{ text: "a", space: true }], {})), [1])
  })

  test("blank words keep their index but add nothing", () => {
    const placed = lineLayout(fontOf("ab"), [{ text: "  ", space: false }, { text: "a", space: false }, { text: "", space: true }, { text: "b", space: false }], {})
    assert.deepEqual(placed.map(item => item.word), [1, 3])
    assert.deepEqual(xsOf(placed), [1, 7])
  })

  test("a space after a blank first word is ignored", () => {
    const placed = lineLayout(fontOf("a"), [{ text: "", space: false }, { text: "a", space: true }], {})
    assert.deepEqual(xsOf(placed), [1])
    assert.equal(placed[0].spaces, 0)
  })

  test("trims each word on its own", () => {
    const placed = lineLayout(fontOf("ab"), [{ text: " a ", space: false }, { text: " b ", space: false }], {})
    assert.deepEqual(xsOf(placed), [1, 7])
  })
})

describe("lineLayout terminators", () => {
  const terminators = { [OPEN]: glyphOf(OPEN, { width: 2, advance: 3, originX: 0 }), [CLOSE]: glyphOf(CLOSE, { width: 2, advance: 3, originX: 0 }) }
  const font = withGlyphs(fontOf("ab"), terminators)

  test("are off by default", () => {
    assert.deepEqual(charsOf(layout(font, "a", {})), ["a"])
  })

  test("wrap the line when asked for", () => {
    const placed = layout(font, "a", { terminators: true })
    assert.deepEqual(charsOf(placed), [OPEN, "a", CLOSE])
    assert.deepEqual(xsOf(placed), [0, 4, 9])
  })

  test("are always added for fonts that force them", () => {
    assert.deepEqual(charsOf(layout({ ...font, forcedTerminators: true }, "a", {})), [OPEN, "a", CLOSE])
  })

  test("are skipped when the font lacks either glyph", () => {
    const partial = withGlyphs(fontOf("a"), { [OPEN]: terminators[OPEN] })
    assert.deepEqual(charsOf(layout(partial, "a", { terminators: true })), ["a"])
  })

  test("do not appear on empty text", () => {
    assert.deepEqual(layout(font, "", { terminators: true }), [])
  })

  test("belong to the first and last words", () => {
    const placed = lineLayout(font, [{ text: "", space: false }, { text: "a", space: false }, { text: "b", space: true }], { terminators: true })
    assert.deepEqual(charsOf(placed), [OPEN, "a", "b", CLOSE])
    assert.deepEqual(placed.map(item => item.word), [1, 1, 2, 2])
  })

  test("are set apart by a space on fonts that ask for it", () => {
    const placed = layout({ ...font, terminatorSpace: true }, "a", { terminators: true })
    assert.deepEqual(xsOf(placed), [0, 12, 25])
    assert.deepEqual(placed.map(item => item.spaces), [0, 1, 1])
  })

  test("can use their own gap instead of the normal space", () => {
    const placed = layout({ ...font, terminatorSpace: true, terminatorSpaceWidth: 2 }, "a", { terminators: true })
    assert.deepEqual(xsOf(placed), [0, 6, 13])
  })

  test("a drawn space beside a terminator belongs to that terminator's word", () => {
    const drawn = withGlyphs({ ...font, terminatorSpace: true }, { " ": glyphOf(" ", { width: 3, advance: 3, originX: 0 }) })
    const placed = lineLayout(drawn, [{ text: "a", space: false }, { text: "b", space: false }], { terminators: true }).filter(item => !item.glyph.fill)
    assert.deepEqual(charsOf(placed), [OPEN, " ", "a", "b", " ", CLOSE])
    assert.deepEqual(placed.map(item => item.word), [0, 0, 0, 1, 1, 1])
  })
})

describe("lineLayout with a space glyph", () => {
  const space = glyphOf(" ", { width: 3, height: 2, advance: 3, originX: 0, mask: Uint8Array.of(1, 0, 1, 0, 1, 0) })
  const tight = glyphOf("a", { width: 4, height: 2, advance: 6, originX: 0 })
  const font = { glyphs: { a: tight, " ": space }, kerning: {} }

  test("keeps the spaces around the text", () => {
    const placed = layout(font, " a ", {})
    assert.deepEqual(placed.filter(item => !item.glyph.fill).map(item => item.glyph.char), [" ", "a", " "])
  })

  test("fills the gap between glyphs from the space's centre column", () => {
    const placed = layout(font, "aa", {})
    assert.deepEqual(charsOf(placed), ["a", " ", "a"])
    assert.deepEqual(xsOf(placed), [0, 4, 6])
    const { glyph } = placed[1]
    assert.equal(glyph.fill, true)
    assert.equal(glyph.width, 2)
    assert.equal(glyph.height, 2)
    assert.deepEqual(Array.from(glyph.mask), [0, 0, 1, 1])
  })

  test("a filler does not change the shared space glyph", () => {
    layout(font, "aa", {})
    assert.equal(font.glyphs[" "].width, 3)
    assert.equal(font.glyphs[" "].fill, undefined)
  })

  test("rounds a fractional gap up to whole pixels", () => {
    const placed = layout(font, "aa", { spacing: 0.5 })
    assert.equal(placed[1].x, 4)
    assert.equal(placed[1].glyph.width, 3)
    assert.equal(placed[2].x, 6.5)
  })

  test("adds no filler for a space with nothing drawn in it", () => {
    const blank = withGlyphs(font, { " ": glyphOf(" ", { width: 0, height: 0 }) })
    assert.ok(layout(blank, "aa", { spacing: 5 }).every(item => !item.glyph.fill))
  })

  test("adds no filler when glyphs touch or overlap", () => {
    assert.deepEqual(charsOf(layout(font, "aa", { spacing: -2 })), ["a", "a"])
    assert.deepEqual(charsOf(layout(font, "aa", { spacing: -3 })), ["a", "a"])
  })

  test("adds no filler before the first glyph", () => {
    const shifted = { ...font, glyphs: { ...font.glyphs, a: { ...tight, originX: 5 } } }
    assert.deepEqual(xsOf(layout(shifted, "a", {})), [5])
  })

  test("places a word space as a real glyph owned by the previous word", () => {
    const placed = lineLayout(font, [{ text: "a", space: false }, { text: "a", space: true }], {})
    assert.deepEqual(charsOf(placed), ["a", " ", " ", "a"])
    assert.deepEqual(xsOf(placed), [0, 4, 6, 9])
    assert.deepEqual(placed.map(item => item.word), [0, 0, 0, 1])
    assert.deepEqual(placed.map(item => item.spaces), [0, 0, 0, 0])
    assert.equal(placed[1].glyph.fill, true)
    assert.equal(placed[2].glyph.fill, undefined)
  })

  test("a filler takes the word of the glyph before it", () => {
    const placed = lineLayout(font, [{ text: "a", space: false }, { text: "a", space: false }], {})
    assert.deepEqual(placed.map(item => item.word), [0, 0, 1])
  })
})
