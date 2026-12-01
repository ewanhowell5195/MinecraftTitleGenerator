import { after, before, beforeEach, describe, mock, test } from "node:test"
import assert from "node:assert/strict"
import { nextTick } from "vue"
import { fakeTimeouts, forbidFetch, quietStorage } from "../helpers/browser.js"

quietStorage()
forbidFetch()
fakeTimeouts()

const { createObject } = await import("#lib/settings/objects.js")
const { editorTitle, runtime, scene } = await import("#lib/state/scene.js")
const { history } = await import("#lib/state/history.js")
const { keepMatched, leadsTo, matchSolved } = await import("#lib/title/match.js")

const { problems } = editorTitle

function chain(count) {
  const objects = Array.from({ length: count }, (_, index) => createObject({ text: `line ${index}` }))
  scene.objects.splice(0, scene.objects.length, ...objects)
  return objects
}

function linked(count) {
  const objects = chain(count)
  for (let i = 0; i < count - 1; i++) Object.assign(objects[i], { matchWidth: objects[i + 1].id, matchBottom: false })
  return objects
}

beforeEach(() => {
  for (const key of Object.keys(runtime)) delete runtime[key]
  for (const key of Object.keys(problems)) delete problems[key]
})

describe("leadsTo", () => {
  test("a line leads to itself", () => {
    const [a] = chain(1)
    assert.equal(leadsTo(a, a, editorTitle), true)
  })

  test("follows a direct match", () => {
    const [a, b] = linked(2)
    assert.equal(leadsTo(a, b, editorTitle), true)
  })

  test("does not follow a match backwards", () => {
    const [a, b] = linked(2)
    assert.equal(leadsTo(b, a, editorTitle), false)
  })

  test("follows a whole chain", () => {
    const [a, b, c, d] = linked(4)
    assert.equal(leadsTo(a, d, editorTitle), true)
    assert.equal(leadsTo(b, d, editorTitle), true)
    assert.equal(leadsTo(d, a, editorTitle), false)
    assert.equal(leadsTo(c, b, editorTitle), false)
  })

  test("is false for unrelated lines", () => {
    const [a, b] = chain(2)
    assert.equal(leadsTo(a, b, editorTitle), false)
  })

  test("stops at a reference that no longer exists", () => {
    const [a, b] = chain(2)
    a.matchWidth = 987654
    assert.equal(leadsTo(a, b, editorTitle), false)
  })

  test("finishes on a loop that misses the target", () => {
    const [a, b, c] = chain(3)
    a.matchWidth = b.id
    b.matchWidth = a.id
    assert.equal(leadsTo(a, c, editorTitle), false)
  })

  test("finds a target inside a loop", () => {
    const [a, b, c] = chain(3)
    a.matchWidth = b.id
    b.matchWidth = c.id
    c.matchWidth = a.id
    assert.equal(leadsTo(a, c, editorTitle), true)
    assert.equal(leadsTo(c, b, editorTitle), true)
  })

  test("finishes when a line matches itself", () => {
    const [a, b] = chain(2)
    a.matchWidth = a.id
    assert.equal(leadsTo(a, b, editorTitle), false)
  })

  test("finishes when a chain runs into a loop", () => {
    const [a, b, c, d] = chain(4)
    a.matchWidth = b.id
    b.matchWidth = c.id
    c.matchWidth = b.id
    assert.equal(leadsTo(a, d, editorTitle), false)
    assert.equal(leadsTo(a, c, editorTitle), true)
  })
})

describe("matchSolved", () => {
  test("is false with no match", () => {
    const [a] = chain(1)
    assert.equal(matchSolved(a, editorTitle), false)
  })

  test("is true when the reference is visible", () => {
    const [a] = linked(2)
    assert.equal(matchSolved(a, editorTitle), true)
  })

  test("is false when the reference is hidden", () => {
    const [a, b] = linked(2)
    b.hidden = true
    assert.equal(matchSolved(a, editorTitle), false)
  })

  test("ignores whether the line itself is hidden", () => {
    const [a] = linked(2)
    a.hidden = true
    assert.equal(matchSolved(a, editorTitle), true)
  })

  test("looks at the end of a chain", () => {
    const [a, b, c] = linked(3)
    assert.equal(matchSolved(a, editorTitle), true)
    b.hidden = true
    assert.equal(matchSolved(a, editorTitle), true)
    b.hidden = false
    c.hidden = true
    assert.equal(matchSolved(a, editorTitle), false)
    assert.equal(matchSolved(b, editorTitle), false)
  })

  test("is false for a reference that no longer exists", () => {
    const [a] = chain(1)
    a.matchWidth = 987654
    assert.equal(matchSolved(a, editorTitle), false)
  })
})

describe("problems and solving", () => {
  before(() => {
    keepMatched(editorTitle)
    scene.camera.fov = 0
  })

  function state(halfWidth, border, offsetY = 0, settled = true) {
    return {
      settled,
      built: {
        border,
        frame: null,
        line: { min: [-halfWidth, 0, -5], max: [halfWidth, 40, 5] },
        body: { triangles: 12, positions: new Float32Array([-halfWidth, 0, -5, halfWidth, 40, 5]) }
      },
      transform: { type: [1, 1, 1], offset: [0, offsetY, 0], rotation: 0, anchor: { y: "bottom", z: "back" }, scale: [1, 1, 1], rotate: [0, 0, 0], translate: [0, 0, 0], outlineGrow: [1, 1, 1] }
    }
  }

  test("starts empty", () => {
    assert.deepEqual(Object.keys(problems), [])
  })

  test("solves a narrower line up to the reference's width", async () => {
    const [target, reference] = linked(2)
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    assert.equal(target.matchScale, 2.5)
    assert.equal(target.scaleY, 1)
    assert.equal(target.id in problems, false)
  })

  test("a line split into words matches as one line", async () => {
    const [first, second, reference] = chain(3)
    for (const word of [first, second]) Object.assign(word, { type: "top", group: 90, matchWidth: reference.id, matchBottom: false })
    runtime[reference.id] = state(100, 2)
    const left = state(40, 2, -60)
    const right = state(40, 2, -60)
    left.built.body.positions = new Float32Array([-40, 0, -5, -5, 40, 5])
    right.built.body.positions = new Float32Array([5, 0, -5, 40, 40, 5])
    const saved = { ...scene.camera }
    Object.assign(scene.camera, { pitch: 0, yaw: 0, tilt: 0 })
    try {
      runtime[first.id] = left
      runtime[second.id] = right
      await nextTick()
      assert.deepEqual(Object.keys(problems), [])
      assert.equal(first.matchScale, 2.5)
      assert.equal(second.matchScale, 2.5)
    } finally {
      Object.assign(scene.camera, saved)
    }
  })

  test("takes the outline width into account", async () => {
    const [target, reference] = linked(2)
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(50, 4, -60)
    await nextTick()
    assert.equal(target.matchScale, 1.96)
  })

  test("the match is its own scale, so the sliders stay yours", async () => {
    const [target, reference] = linked(2)
    target.scaleX = 1.5
    target.scaleY = 2
    target.linkScale = 1.5
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    assert.equal(target.matchScale, 2.5)
    assert.equal(target.scaleX, 1.5)
    assert.equal(target.scaleY, 2)
    assert.equal(target.linkScale, 1.5)
  })

  test("removing the match drops its scale and leaves the sliders", async () => {
    const [target, reference] = linked(2)
    target.scaleX = 1.5
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    target.matchWidth = null
    await nextTick()
    assert.equal(target.matchScale, 1)
    assert.equal(target.scaleX, 1.5)
  })

  describe("bottom edge", () => {
    function withBottom(halfWidth, border, left, right, offsetY = 0) {
      const made = state(halfWidth, border, offsetY)
      made.built.bottom = { left, right }
      return made
    }

    test("widest part ignores the bottom of the row", async () => {
      const [target, reference] = linked(2)
      runtime[reference.id] = withBottom(100, 0, [-50, 0], [50, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 2)
    })

    test("measures the widest point in the bottom of the row", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = withBottom(100, 0, [-50, 0], [50, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 1)
    })

    test("moves the line sideways when the bottom of the row is off centre", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = withBottom(100, 0, [-60, 0], [40, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 1)
      assert.equal(target.matchOffset, -10)
    })

    test("widest part leaves the line centred", async () => {
      const [target, reference] = linked(2)
      runtime[reference.id] = withBottom(100, 0, [-60, 0], [40, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchOffset, 0)
    })

    test("the line's own position doesn't change the sideways move", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = withBottom(100, 0, [-60, 0], [40, 0])
      const moved = state(50, 0, -60)
      moved.transform.translate = [25, 0, 0]
      moved.transform.matchOffset = 30
      runtime[target.id] = moved
      await nextTick()
      assert.equal(target.matchOffset, -10)
      assert.equal(target.matchScale, 1)
    })

    test("removing the match puts the line back", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = withBottom(100, 0, [-60, 0], [40, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchOffset, -10)
      target.matchWidth = null
      await nextTick()
      assert.equal(target.matchOffset, 0)
    })

    test("changing the option solves again", async () => {
      const [target, reference] = linked(2)
      runtime[reference.id] = withBottom(100, 0, [-50, 0], [50, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 2)
      target.matchBottom = true
      await nextTick()
      assert.equal(target.matchScale, 1)
    })

    test("counts the outline", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = withBottom(100, 2, [-50, 0], [50, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 1.04)
    })

    test("takes the ends from every word in the row", async () => {
      const [target, first, second] = chain(3)
      target.matchWidth = first.id
      target.matchBottom = true
      first.group = 7
      second.group = 7
      runtime[first.id] = withBottom(100, 0, [-60, 0], [-10, 0])
      runtime[second.id] = withBottom(100, 0, [10, 0], [40, 0])
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(target.matchScale, 1)
    })

    test("a row with nothing in it records the problem", async () => {
      const [target, reference] = linked(2)
      target.matchBottom = true
      runtime[reference.id] = state(100, 0)
      runtime[target.id] = state(50, 0, -60)
      await nextTick()
      assert.equal(problems[target.id], "this row has no bottom to measure")
    })
  })

  test("a chain is solved against its last line", async () => {
    const [first, second, last] = linked(3)
    runtime[last.id] = state(100, 2)
    runtime[second.id] = state(40, 2, -60)
    runtime[first.id] = state(25, 2, -120)
    await nextTick()
    assert.equal(first.matchScale, 4)
    assert.equal(second.matchScale, 2.5)
  })

  test("solving does not create an undo step", async () => {
    const [target, reference] = linked(2)
    mock.timers.tick(300)
    history.undo = []
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    mock.timers.tick(300)
    assert.equal(target.matchScale, 2.5)
    assert.equal(history.undo.length, 0)
  })

  test("a line that cannot be solved records the problem and keeps its scale", async () => {
    const [target, reference] = linked(2)
    target.matchScale = 1.2
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(0, 0, -60)
    await nextTick()
    assert.equal(problems[target.id], "these texts' edges can't be lined up by scaling")
    assert.equal(target.matchScale, 1.2)
  })

  test("the problem clears once the line can be solved", async () => {
    const [target, reference] = linked(2)
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(0, 0, -60)
    await nextTick()
    assert.equal(target.id in problems, true)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    assert.equal(target.id in problems, false)
    assert.equal(target.matchScale, 2.5)
  })

  test("a hidden reference leaves the scale alone", async () => {
    const [target, reference] = linked(2)
    reference.hidden = true
    target.matchScale = 1.2
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    assert.equal(target.matchScale, 1.2)
    assert.equal(target.id in problems, false)
  })

  test("a line still building is not solved yet", async () => {
    const [target, reference] = linked(2)
    runtime[reference.id] = state(100, 2)
    runtime[target.id] = state(40, 2, -60, false)
    await nextTick()
    assert.equal(target.matchScale, 1)
    runtime[target.id] = state(40, 2, -60)
    await nextTick()
    assert.equal(target.matchScale, 2.5)
  })
})

describe("rows scaled by their stretch marks", () => {
  before(() => {
    scene.camera.fov = 70
  })

  after(() => {
    scene.camera.fov = 0
  })

  function state(halfWidth, height, offsetY, scale = [1, 1, 1]) {
    return {
      settled: true,
      built: { border: 2, frame: null, line: { min: [-halfWidth, 0, -5], max: [halfWidth, height, 5] }, body: { triangles: 12, positions: new Float32Array([-halfWidth, 0, -5, halfWidth, height, 5]) } },
      transform: { type: [1, 1, 1], offset: [0, offsetY, 0], rotation: 0, anchor: { y: "bottom", z: "back" }, scale, rotate: [0, 0, 0], translate: [0, 0, 0], outlineGrow: [1, 1, 1] }
    }
  }

  async function solved(values, referenceState = state(100, 80, 0), targetState = state(40, 40, 100)) {
    const [target, reference] = linked(2)
    Object.assign(reference, values.reference)
    Object.assign(target, { type: "bottom" }, values.target)
    runtime[reference.id] = referenceState
    runtime[target.id] = targetState
    await nextTick()
    assert.equal(target.id in problems, false)
    return target.matchScale
  }

  test("a reference whose height is built into its letters solves like the same letters unscaled", async () => {
    const plain = await solved({ reference: { scaleY: 1 } })
    assert.notEqual(plain, 1)
    assert.equal(await solved({ reference: { scaleY: 2, scaleMarked: true } }), plain)
  })

  test("a target whose height is built into its letters solves like the same letters unscaled", async () => {
    const plain = await solved({ target: { scaleY: 1 } }, state(100, 40, 0), state(40, 80, 100))
    assert.equal(await solved({ target: { scaleY: 2, scaleMarked: true } }, state(100, 40, 0), state(40, 80, 100)), plain)
  })

  test("a height the slider still scales is counted", async () => {
    const plain = await solved({ reference: { scaleY: 1 } })
    assert.notEqual(await solved({ reference: { scaleY: 2 } }, state(100, 80, 0, [1, 2, 1])), plain)
  })

  test("a target that grows taller with the match still does", async () => {
    const fixed = await solved({ target: { matchScaleY: false } })
    assert.notEqual(await solved({ target: { matchScaleY: true } }), fixed)
  })

  async function viewed(angle) {
    const saved = { ...scene.camera }
    Object.assign(scene.camera, angle)
    try {
      return await solved({})
    } finally {
      Object.assign(scene.camera, saved)
    }
  }

  test("a view along the depth edges matches the model's width", async () => {
    assert.equal(await viewed({ pitch: 0, yaw: 0 }), 2.5)
    assert.equal(await viewed({ pitch: 5, yaw: 0 }), 2.5)
  })

  test("a steep view lines the edges up on screen", async () => {
    assert.notEqual(await viewed({ pitch: 60, yaw: 0 }), 2.5)
  })

  test("a top text matched to a top text keeps the model's width from any view", async () => {
    const saved = { ...scene.camera }
    Object.assign(scene.camera, { pitch: 60, yaw: 20 })
    try {
      assert.equal(await solved({ target: { type: "top" } }), 2.5)
    } finally {
      Object.assign(scene.camera, saved)
    }
  })

  test("a target whose height is built in is not made taller by the match", async () => {
    const marked = { ...state(40, 40, 100), font: { glyphs: { a: { stretch: [3] } } } }
    const fixed = await solved({ target: { scaleMarked: true } }, undefined, marked)
    assert.equal(await solved({ target: { scaleMarked: true, matchScaleY: true } }, undefined, marked), fixed)
  })
})
