import assert from "node:assert/strict"
import fs from "node:fs"
import { describe, test } from "node:test"
import { GENERATED_SETTINGS } from "#lib/texture/overlays/settings.js"
import { decodeTitle, encodeTitle, openableTitle, titleBody } from "#lib/link/linkformat.js"
import { readTitleBytes, unknownSetting, writeLines } from "#lib/link/linkKeys.js"
import { UPLOAD_KEYS } from "#lib/link/uploads.js"
import { typeDefaults } from "#lib/settings/defaults.js"
import { LAYER } from "#lib/settings/textureDefaults.js"
import { FILE_VERSION } from "#lib/settings/upgrades.js"

const fixtures = JSON.parse(fs.readFileSync(new URL("../fixtures/links.json", import.meta.url), "utf8"))

function roundTrip(lines) {
  return readTitleBytes(writeLines(lines)).lines
}

function isCompact(key, value) {
  return writeLines([{ [key]: value }])[2] !== 0
}

describe("camera in links", () => {
  test("a default camera leaves the code exactly as it was", () => {
    const lines = [{ text: "camera" }]
    assert.equal(encodeTitle({ version: FILE_VERSION, lines, camera: { fov: 43, yaw: 0 } }).code, encodeTitle({ version: FILE_VERSION, lines }).code)
    assert.equal(decodeTitle(encodeTitle({ version: FILE_VERSION, lines }).code).camera, undefined)
  })

  test("a changed camera comes back with only its changes", () => {
    const title = decodeTitle(encodeTitle({ version: FILE_VERSION, lines: [{ text: "camera" }], camera: { pitch: 0, yaw: -12.5, tilt: 0, fov: 0, fixedDistance: false } }).code)
    assert.deepEqual(title.lines, [{ text: "camera" }])
    assert.deepEqual(title.camera, { pitch: 0, yaw: -12.5, tilt: 0, fov: 0 })
  })

  test("an empty camera after the lines is refused", () => {
    assert.throws(() => decodeTitle(`A${Buffer.from(Array.from(writeLines([{ text: "camera" }])).concat(0)).toString("base64url")}`))
  })
})

describe("alternates in links", () => {
  test("round trips each line's and word's alternate choices", () => {
    const lines = [{ text: "banana", alternates: { "Creeper A": false, "Version 2 N": true } }, { words: [{ text: "a", alternates: {} }, { text: "b", alternates: { "Version 2 &": true } }] }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: FILE_VERSION, lines }).code).lines, lines)
    assert.equal(unknownSetting(lines), null)
  })

  test("an old link's creeper face reads the same as the Creeper A alternate", () => {
    const old = encodeTitle({ version: 10, lines: [{ text: "a", creeperFace: false }] }).code
    assert.equal(titleBody(old), encodeTitle({ version: FILE_VERSION, lines: [{ text: "a", alternates: { "Creeper A": false } }] }).code.slice(1))
  })
})

describe("twist in links", () => {
  test("round trips the twist centres", () => {
    const lines = [{ twistRibbon: 30, twistRibbonCentre: 25, twistRibbonMirror: true, twistDoor: -10, twistDoorCentre: 100 }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: 5, lines }).code).lines, lines)
  })

  test("round trips every twist setting, in both directions", () => {
    const lines = [{ twistRibbon: -135, twistRibbonAnchor: "left", twistRibbonMirror: false, twistDoor: 45.5, twistDoorAnchor: "centre", twistDoorSame: true }, { twistRibbon: 180, twistRibbonAnchor: "right", twistDoor: -1, twistDoorAnchor: "right" }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: 2, lines }).code).lines, lines)
  })

  test("round trips the fan settings, alone and with the other twists", () => {
    const lines = [{ twistFan: -45.5, twistFanCentre: 0, twistFanRoll: false }, { twistRibbon: 30, twistDoor: 60, twistFan: 180, twistFanCentre: 100, twistFanHeight: -150, words: [{ text: "a" }, { text: "b" }] }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: FILE_VERSION, lines }).code).lines, lines)
    assert.equal(unknownSetting(lines), null)
  })

  test("round trips the word twist settings on each word", () => {
    const lines = [{ words: [{ text: "a", wordTwistRibbon: -60.5, wordTwistRibbonCentre: 0, wordTwistRibbonMirror: true }, { text: "b", wordTwistDoor: 90, wordTwistDoorCentre: 100, wordTwistDoorSame: true, wordTwistDoorRoll: false }, { text: "c", wordTwistFan: -180, wordTwistFanCentre: 25, wordTwistFanHeight: 75 }] }, { text: "d", twistRibbon: 20, wordTwistFan: 45 }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: FILE_VERSION, lines }).code).lines, lines)
    assert.deepEqual(roundTrip(lines), lines)
    assert.equal(unknownSetting(lines), null)
  })

  test("the word twist settings come after every older setting", () => {
    assert.equal(encodeTitle({ version: 7, lines: [{ text: "word", wordTwistRibbon: 10, wordTwistFanRoll: false }] }).code, "OAQMCERQ_gvYCoAGKAw")
  })

  test("the fan settings come after every older setting", () => {
    assert.equal(encodeTitle({ version: 7, lines: [{ text: "fan", twistFan: 30, twistFanCentre: 25, twistFanRoll: false }] }).code, "OAQQCDR3C7gLgA_ACkAPyAg")
  })
})

describe("old links", () => {
  for (const { name, code, lines } of fixtures) {
    test(name, () => {
      assert.deepEqual(decodeTitle(code), { version: 1, lines })
    })
  }
})

describe("settings table", () => {
  const { group, ...settings } = typeDefaults("top")

  for (const [key, value] of Object.entries(settings).filter(([key]) => !UPLOAD_KEYS.includes(key))) {
    test(`${key} is stored compactly`, () => {
      assert.ok(isCompact(key, value))
      assert.deepEqual(roundTrip([{ [key]: value }])[0][key], Array.isArray(value) && key === "stops" ? value.map(stop => ({ ...stop, colour: stop.colour.toLowerCase() })) : value)
    })
  }

  test("line words are stored compactly", () => {
    assert.ok(isCompact("words", [{ text: "a" }]))
  })

  for (const [key, value] of Object.entries(LAYER).filter(([key]) => key !== "file")) {
    test(`overlay ${key} is stored compactly`, () => {
      assert.ok(isCompact(key, value))
    })
  }

  const generated = new Map(Object.values(GENERATED_SETTINGS).flat().map(setting => [setting.key, setting]))
  for (const [key, setting] of generated) {
    test(`generated overlay ${key} is stored compactly`, () => {
      for (const list of ["overlays", "edgeOverlays"]) {
        const lines = [{ [list]: [{ overlay: "shine", source: "premade", [key]: setting.options ? setting.options.at(-1).value : 40 }] }]
        assert.ok(!Buffer.from(writeLines(lines)).includes(key))
        assert.deepEqual(roundTrip(lines), lines)
        assert.equal(unknownSetting(lines), null)
      }
    })
  }

  test("a line's fade is still on or off", () => {
    assert.ok(isCompact("fade", true))
    assert.equal(unknownSetting([{ fade: 40 }]), "fade")
  })

  test("a hidden overlay layer is shared compactly and stays hidden", () => {
    for (const list of ["overlays", "edgeOverlays"]) {
      const lines = [{ [list]: [{ overlay: "shine", hidden: true }, { overlay: "dust" }] }]
      assert.ok(!Buffer.from(writeLines(lines)).includes("hidden"))
      assert.deepEqual(roundTrip(lines), lines)
      assert.equal(unknownSetting(lines), null)
    }
  })

  test("an overlay fade opens and can be shared", () => {
    const { lines } = decodeTitle("EAQICFQKB71oSAQQGBQKB71rcAQAQwAzWAYAK")
    assert.deepEqual(lines, [{ text: "shine", overlays: [{ overlay: "shine", source: "premade", opacity: 100, fade: 80 }] }])
    assert.equal(unknownSetting(lines), null)
  })
})

describe("values", () => {
  for (const value of [0, 1, 7, 8, 100, 359, 123456789, -1, -180, -180.25, 0.5, 0.7977, 0.000001, 1 / 3, 0.1 + 0.2, 1e21, -(2 ** 50), 2 ** 44, Number.MAX_VALUE, Number.MIN_VALUE]) {
    test(`number ${value}`, () => {
      assert.equal(roundTrip([{ hue: value }])[0].hue, value)
    })
  }

  test("simple numbers take few bytes", () => {
    assert.equal(writeLines([{ hue: 5 }]).length, 4)
    assert.equal(writeLines([{ hue: 359 }]).length, 5)
  })

  test("a Minecraft texture and its version", () => {
    const line = { textureSource: "tileable", tileableSource: "minecraft", minecraftTexture: "stone", minecraftVersion: "26.4-snapshot-7" }
    assert.deepEqual(roundTrip([line]), [line])
  })

  test("a block state", () => {
    const line = { shape: "minecraft.block.oak_stairs", shapeVersion: "26.2", blockState: { facing: "east", half: "top", shape: "inner_left", waterlogged: "false" } }
    assert.deepEqual(roundTrip([line]), [line])
    assert.ok(isCompact("blockState", line.blockState))
  })

  test("item components", () => {
    const line = { shape: "minecraft.item.crossbow", shapeVersion: "26.3", itemComponents: { charged_projectiles: [{ id: "firework_rocket" }], trim: { material: "gold" }, dyed_color: "#ff0000", "crossbow/pull": 0.79 } }
    assert.deepEqual(roundTrip([line]), [line])
  })

  test("overlay wrapping", () => {
    const line = { overlays: [{ overlay: "wave", source: "premade", sideWrap: false, edgeWrap: true }] }
    assert.deepEqual(roundTrip([line]), [line])
  })

  test("layer shadow settings", () => {
    const line = { overlays: [{ overlay: "layer_shadow", source: "premade", angle: 135, distance: 2.5, blur: 4 }] }
    assert.deepEqual(roundTrip([line]), [line])
  })

  test("true and false", () => {
    assert.deepEqual(roundTrip([{ fade: true, smooth: false }]), [{ fade: true, smooth: false }])
  })

  test("booleans take only their key", () => {
    assert.equal(writeLines([{ spaceBefore: true }]).length, 3)
  })

  test("null", () => {
    assert.deepEqual(roundTrip([{ matchWidth: null, texture: null }]), [{ matchWidth: null, texture: null }])
    assert.deepEqual(roundTrip([{ matchWidth: 0, matchBottom: true }]), [{ matchWidth: 0, matchBottom: true }])
  })

  test("text keeps any characters", () => {
    for (const text of ["", " ", "héllo wörld", "✨ emoji 🎉", "日本語", "a\nb\t\"c\""]) {
      assert.deepEqual(roundTrip([{ text }]), [{ text }])
    }
  })

  test("long text", () => {
    const text = "minecraft ".repeat(100)
    assert.deepEqual(roundTrip([{ text }]), [{ text }])
  })

  test("colours take 3 bytes and come back lowercase", () => {
    assert.equal(writeLines([{ borderColour: "#FFAA00" }]).length, 6)
    assert.deepEqual(roundTrip([{ borderColour: "#FFAA00" }]), [{ borderColour: "#ffaa00" }])
  })

  test("gradient stops", () => {
    const stops = [{ colour: "#ff8800", position: 0 }, { colour: "#3300aa", position: 33.5 }, { colour: "#000000", position: 100 }]
    assert.deepEqual(roundTrip([{ stops }]), [{ stops }])
  })

  test("nested words and overlays", () => {
    const lines = [{ type: "bottom", matchWidth: 0, words: [{ text: "one", overlays: [{ overlay: "outline", blend: "screen", opacity: 50, seed: 12345 }] }, { text: "two", edgeOverlays: [] }] }]
    assert.deepEqual(roundTrip(lines), lines)
  })

  test("no lines, no settings", () => {
    assert.deepEqual(roundTrip([]), [])
    assert.deepEqual(roundTrip([{}]), [{}])
  })
})

describe("values the table cannot hold", () => {
  const cases = {
    "a setting missing from the table": { brandNew: { a: [1, 2] } },
    "text where a number goes": { scaleX: "1" },
    "a number where text goes": { text: 5 },
    "a number where a boolean goes": { fade: 40 },
    "null where a boolean goes": { fade: null },
    "an unknown choice": { blend: "plus-lighter" },
    "a colour that is not hex": { colour: "red" },
    "a colour with alpha": { borderColour: "#ffffff80" },
    "a stop with extra fields": { stops: [{ colour: "#ff0000", position: 0, extra: 1 }] },
    "a list of the wrong things": { overlays: [1, 2] }
  }

  for (const [name, line] of Object.entries(cases)) {
    test(name, () => {
      assert.deepEqual(roundTrip([line]), [line])
    })
  }

  test("an unknown setting cannot set the prototype", () => {
    const [line] = roundTrip([JSON.parse('{ "__proto__": { "polluted": true } }')])
    assert.equal(Object.getPrototypeOf(line), Object.prototype)
    assert.equal(line.polluted, undefined)
    assert.equal({}.polluted, undefined)
  })
})

describe("uploaded overlays", () => {
  const pixel = "data:image/png;base64,AAAA"

  test("are left out and counted", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ overlays: [{ source: "file", file: pixel }, { overlay: "outline" }], edgeOverlays: [{ source: "file", file: pixel }] }] })
    assert.equal(skipped, 2)
    assert.deepEqual(decodeTitle(code).lines, [{ overlays: [{ overlay: "outline" }], edgeOverlays: [] }])
  })

  test("in words are left out and counted", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ words: [{ text: "a", overlays: [{ source: "file", file: pixel }] }, { text: "b" }] }] })
    assert.equal(skipped, 1)
    assert.deepEqual(decodeTitle(code).lines, [{ words: [{ text: "a", overlays: [] }, { text: "b" }] }])
  })

  test("an empty upload slot is dropped but not counted", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ overlays: [{ source: "file" }] }] })
    assert.equal(skipped, 0)
    assert.deepEqual(decodeTitle(code).lines, [{ overlays: [] }])
  })

  test("old image data on a built-in overlay is removed", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ overlays: [{ overlay: "outline", file: pixel }] }] })
    assert.equal(skipped, 0)
    assert.deepEqual(decodeTitle(code).lines, [{ overlays: [{ overlay: "outline" }] }])
  })

  test("the title passed in is left alone", () => {
    const lines = [{ overlays: [{ source: "file", file: pixel }], words: [{ overlays: [{ source: "file", file: pixel }] }] }]
    const before = structuredClone(lines)
    encodeTitle({ version: 1, lines })
    assert.deepEqual(lines, before)
  })
})

describe("separate layers in links", () => {
  const pixel = "data:image/png;base64,AAAA"

  test("each layer's own settings come back as they were", () => {
    const line = { font: "minecraft-wiki", separateTexture: true, separateOverlays: true, layerSettings: [{ textureSource: "gradient", stops: [{ colour: "#ff0000", position: 0 }, { colour: "#0000ff", position: 100 }], overlays: [{ overlay: "outline", fade: 40 }] }] }
    const { code } = encodeTitle({ version: FILE_VERSION, lines: [line] })
    assert.deepEqual(decodeTitle(code).lines, [line])
    assert.equal(openableTitle(code).lines.length, 1)
  })

  test("uploads inside a layer are left out and counted", () => {
    const { code, skipped } = encodeTitle({ version: FILE_VERSION, lines: [{ separateTexture: true, separateOverlays: true, layerSettings: [{ textureSource: "custom", customTexture: pixel, overlays: [{ source: "file", file: pixel }, { overlay: "outline" }] }] }] })
    assert.equal(skipped, 2)
    assert.deepEqual(decodeTitle(code).lines, [{ separateTexture: true, separateOverlays: true, layerSettings: [{ overlays: [{ overlay: "outline" }] }] }])
  })
})

describe("link codes", () => {
  const title = { version: 1, lines: [{ text: "hello", texture: "grass", hue: 120 }] }

  test("round trip", () => {
    assert.deepEqual(decodeTitle(encodeTitle(title).code), title)
  })

  test("only use characters safe in a url", () => {
    for (let hue = 0; hue < 360; hue++) {
      assert.match(encodeTitle({ version: 1, lines: [{ text: "?>~ÿ", hue }] }).code, /^[A-Za-z0-9_-]+$/)
    }
  })

  test("start with the version and whether the rest is compressed", () => {
    assert.equal(encodeTitle(title).code[0], "C")
    assert.equal(encodeTitle({ version: 10, lines: [{ text: "same" }, { text: "same" }, { text: "same" }, { text: "same" }] }).code[0], "V")
  })

  test("report a newer version instead of rejecting it", () => {
    assert.equal(decodeTitle(encodeTitle({ ...title, version: 31 }).code).version, 31)
  })

  test("refuse a version the first character can't hold", () => {
    assert.throws(() => encodeTitle({ ...title, version: 32 }), /version 32/)
  })

  test("words that share settings open as they were saved", () => {
    const lines = [{ type: "bottom", scaleX: 0.8, words: [{ text: "title", texture: "fired", hue: 10, customBorder: true }, { text: "generator", texture: "fired", hue: 20, customBorder: true }] }, { words: [{ text: "one", texture: "ice" }] }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: 1, lines }).code).lines, lines)
  })

  test("a twist anchor on a line stays on the line", () => {
    const lines = [{ twistRibbonAnchor: "left", words: [{ text: "a", texture: "ice" }, { text: "b", texture: "ice" }] }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: 1, lines }).code).lines, lines)
  })

  test("only compress when it is shorter", () => {
    const lines = Array.from({ length: 6 }, () => ({ text: "repeated", texture: "cracked", overlays: [{ overlay: "highlights_top", opacity: 50 }] }))
    assert.ok(encodeTitle({ version: 1, lines }).code.length < 1 + Math.ceil(writeLines(lines).length * 4 / 3))
    assert.deepEqual(decodeTitle(encodeTitle({ version: 1, lines }).code).lines, lines)
  })

  test("stay short for the generator logo", () => {
    const logo = fixtures.find(fixture => fixture.name === "the generator logo")
    assert.ok(encodeTitle({ version: 1, lines: logo.lines }).code.length <= 110)
  })
})

describe("damaged links", () => {
  const { code } = encodeTitle({ version: 1, lines: fixtures.find(fixture => fixture.name === "the generator logo").lines })

  test("every cut off length is rejected", () => {
    const bytes = writeLines(decodeTitle(code).lines)
    for (let length = 0; length < bytes.length; length++) {
      assert.throws(() => readTitleBytes(bytes.subarray(0, length)))
    }
  })

  test("extra data is rejected", () => {
    assert.throws(() => readTitleBytes(new Uint8Array(Array.from(writeLines([{}])).concat(0, 0))))
  })

  test("an unknown setting id is rejected", () => {
    assert.throws(() => readTitleBytes(new Uint8Array([1, 1, 254, 127])))
  })

  test("an unknown choice is rejected", () => {
    assert.throws(() => readTitleBytes(new Uint8Array([1, 1, 6, 99])))
  })

  test("broken text is rejected", () => {
    assert.throws(() => readTitleBytes(new Uint8Array([1, 1, 2, 1, 255])))
  })

  test("an endless number is rejected", () => {
    assert.throws(() => readTitleBytes(new Uint8Array(Array(20).fill(255))))
  })

  for (const [name, bad] of Object.entries({ "nothing": "", "no version": "!abc", "bad characters": "1!!!!", "only a version": "1" })) {
    test(`${name} gives the damaged message`, () => {
      assert.throws(() => decodeTitle(bad), { message: "it is incomplete or damaged" })
    })
  }
})

describe("names in links", () => {
  test("names of every length round trip", () => {
    for (const name of ["", "a", "ab", "abc", "abcd", "story_mode", "1.21.4", "26.4-snapshot-7", "cracked_polished_blackstone_bricks", "..--__99zz"]) {
      for (const key of ["texture", "textureVariant", "tileable", "tileableVariant", "minecraftTexture", "minecraftVersion"]) assert.equal(roundTrip([{ [key]: name }])[0][key], name)
      assert.equal(roundTrip([{ overlays: [{ overlay: name }] }])[0].overlays[0].overlay, name)
    }
  })

  test("names are packed into fewer bytes than their letters", () => {
    assert.equal(writeLines([{ font: "minecraft-legends" }]).length, 3 + 1 + 12)
  })

  test("a custom shape becomes the blank plate in a link", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ shape: "custom", customFont: { kind: "silhouette", fileName: "shape.png", data: "data:image/png;base64,AAAA" } }] })
    assert.equal(skipped, 1)
    assert.deepEqual(decodeTitle(code).lines, [{ shape: "minecraft-ten-blank" }])
  })

  test("shapes are stored by their id", () => {
    for (const id of ["cube", "minecraft-ten-blank", "dungeons-skull", "minecraft.block.oak_log", "minecraft.item.diamond_sword"]) assert.equal(roundTrip([{ shape: id }])[0].shape, id)
  })

  test("a name with other characters still round trips", () => {
    assert.equal(roundTrip([{ texture: "Fancy Name" }])[0].texture, "Fancy Name")
  })
})

describe("text in links", () => {
  test("every kind of text round trips", () => {
    for (const text of ["", "a", "MINECRAFT", "update text here", "John doe's", "{ dungeons }", "java & bedrock", "minecrAft", "kalmax0328's", "\u{1F333}", "café", "\u{1F633}£€@"]) assert.equal(roundTrip([{ text }])[0].text, text)
  })

  test("links keep text in the case it was typed, for fonts with both cases", () => {
    const lines = [{ text: "MINECRAFT" }, { words: [{ text: "Title" }, { text: "minecrAft" }] }]
    assert.deepEqual(decodeTitle(encodeTitle({ version: 1, lines }).code).lines, lines)
  })

  test("letters and digits pack smaller than punctuation", () => {
    assert.ok(writeLines([{ text: "java edition" }]).length < writeLines([{ text: "java.edition" }]).length)
    assert.ok(writeLines([{ text: "java.edition" }]).length < writeLines([{ text: "javaéedition" }]).length)
  })

  test("text the characters can't cover is stored as it is", () => {
    assert.equal(writeLines([{ text: "\u{1F333}" }]).length, 3 + 1 + 4)
  })
})

describe("uploads in links", () => {
  test("a custom texture is left out and counted", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ text: "a", textureSource: "custom", customTexture: "data:image/png;base64,AAAA", customTextureMode: "tileable", tileableScale: 3 }] })
    assert.equal(skipped, 1)
    assert.deepEqual(decodeTitle(code).lines, [{ text: "a", tileableScale: 3 }])
  })

  test("a custom font is left out, so the link opens in the default font", () => {
    const { code, skipped } = encodeTitle({ version: 1, lines: [{ text: "a", font: "custom-abc", customFont: { kind: "ascii", data: "data:image/png;base64,AAAA" }, depth: 30 }] })
    assert.equal(skipped, 1)
    assert.deepEqual(decodeTitle(code).lines, [{ text: "a", depth: 30 }])
  })
})

describe("opening a link", () => {
  function codeOf(lines, version = FILE_VERSION) {
    return encodeTitle({ version, lines }).code
  }

  test("gives back the title", () => {
    const lines = [{ text: "hello", texture: "grass", hue: 120 }, { matchWidth: 0, words: [{ text: "a" }, { text: "b", spaceBefore: false }] }]
    assert.deepEqual(openableTitle(codeOf(lines)), { version: FILE_VERSION, lines })
  })

  const unreadable = { "values stored by name": "unknownSetting", "every nullable setting as null": "text" }

  for (const { name, code } of fixtures) {
    test(unreadable[name] ? `${name} are refused` : `${name} still opens`, () => {
      if (unreadable[name]) assert.throws(() => openableTitle(code), { message: `it has a setting that can't be read: ${unreadable[name]}` })
      else assert.doesNotThrow(() => openableTitle(code))
    })
  }

  const refused = {
    "a number where text goes": [[{ text: 5 }], "text"],
    "nothing where text goes": [[{ text: null }], "text"],
    "nothing where a list goes": [[{ stops: null }], "stops"],
    "a setting this version does not have": [[{ brandNew: 1 }], "brandNew"],
    "text where a number goes": [[{ scaleX: "wide" }], "scaleX"],
    "a number where an id goes": [[{ texture: 5 }], "texture"],
    "an unknown choice": [[{ type: "sideways" }], "type"],
    "stops that are not stops": [[{ stops: [1, 2] }], "stops"],
    "a wrong value inside a word": [[{ words: [{ text: "a" }, { hue: "red" }] }], "hue"],
    "a wrong value inside an overlay": [[{ overlays: [{ overlay: "shine", opacity: "half" }] }], "opacity"]
  }

  for (const [name, [lines, key]] of Object.entries(refused)) {
    test(`refuses ${name} and names the setting`, () => {
      assert.throws(() => openableTitle(codeOf(lines)), { message: `it has a setting that can't be read: ${key}` })
    })
  }

  test("allows nothing where a setting starts as nothing, and where a number goes", () => {
    const lines = [{ texture: null, textureVariant: null, matchWidth: null, linkScale: null, wordDepth: null, scaleX: null }]
    assert.deepEqual(openableTitle(codeOf(lines)).lines, lines)
  })

  test("allows a name with other characters, which can't be shared", () => {
    const lines = [{ textureSource: "tileable", tileableSource: "minecraft", minecraftTexture: "blockDiamond", minecraftVersion: "3D Shareware v1.34" }]
    assert.deepEqual(openableTitle(codeOf(lines)).lines, lines)
    assert.equal(unknownSetting(lines), "minecraftTexture")
  })

  test("a damaged link gives the damaged message", () => {
    assert.throws(() => openableTitle("1!!!!"), { message: "it is incomplete or damaged" })
  })
})

describe("comparing codes", () => {
  function codeOf(lines, version) {
    return encodeTitle({ version, lines }).code
  }

  test("the same title from an older version is the same when the upgrade changes nothing", () => {
    const lines = [{ text: "hello", texture: "grass" }]
    assert.equal(titleBody(codeOf(lines, 1)), titleBody(codeOf(lines, FILE_VERSION)))
  })

  test("the same settings from an older version are another title when they open differently", () => {
    const lines = [{ text: "deep", depth: 30 }]
    assert.equal(codeOf(lines, 4).slice(1), codeOf(lines, FILE_VERSION).slice(1))
    assert.notEqual(titleBody(codeOf(lines, 4)), titleBody(codeOf(lines, FILE_VERSION)))
    assert.equal(titleBody(codeOf(lines, 4)), titleBody(codeOf([{ text: "deep", depth: 30, depthAnchor: "front" }], FILE_VERSION)))
  })

  test("the same code always compares the same", () => {
    const code = codeOf([{ text: "serif", font: "block-serif" }], 2)
    assert.equal(titleBody(code), titleBody(code))
  })

  test("a code that can't be read is compared as it is", () => {
    assert.equal(titleBody("A!!!!"), "!!!!")
    assert.equal(titleBody("2same"), titleBody("3same"))
  })
})
