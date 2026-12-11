import assert from "node:assert/strict"
import { afterEach, describe, test } from "node:test"
import { googleFontBytes, googleFontSource } from "#lib/font/googleFonts.js"
import { needsCharacters } from "#lib/font/customFonts.js"
import { platform, usePlatform } from "#lib/core/platform.js"

describe("extra characters from Google Fonts", () => {
  const realFetch = globalThis.fetch
  const realCache = platform.cachedFont

  afterEach(() => {
    globalThis.fetch = realFetch
    usePlatform({ cachedFont: realCache })
  })

  function stubbed() {
    const asked = { urls: [], names: [] }
    globalThis.fetch = async url => {
      asked.urls.push(url)
      return url.startsWith("https://fonts.googleapis.com") ? new Response("src: url(https://fonts.gstatic.com/s/test.ttf)") : new Response(new Uint8Array([1]))
    }
    usePlatform({ cachedFont: (name, load) => (asked.names.push(name), load()) })
    return asked
  }

  test("the font file asks for the extra characters too, and caches apart from the plain one", async () => {
    const asked = stubbed()
    await googleFontBytes({ family: "Press Start 2P", style: "400" }, "Áá→")
    await googleFontBytes({ family: "Press Start 2P", style: "400" })
    assert.ok(decodeURIComponent(asked.urls[0]).endsWith("Áá→"))
    assert.ok(!decodeURIComponent(asked.urls[2]).includes("→"))
    assert.deepEqual(asked.names, ["Press Start 2P 400 c1-e1-2192", "Press Start 2P 400"])
  })
})

describe("which text needs a font rebuilt", () => {
  const google = googleFontSource("Press Start 2P", "400")

  test("text in the usual character set needs nothing more", () => {
    assert.equal(needsCharacters(google, "Hello, World! 123 'quoted' \"too\""), false)
  })

  test("characters outside it do, but marks and invisible characters don't", () => {
    assert.equal(needsCharacters(google, "via → ñ"), true)
    assert.equal(needsCharacters(google, "́​"), false)
  })

  test("only fonts built from outlines take extra characters", () => {
    assert.equal(needsCharacters({ kind: "ascii", data: "data:image/png;base64,", height: 8 }, "→"), false)
  })
})
