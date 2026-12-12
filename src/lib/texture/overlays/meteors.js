import { hashed, random } from "./random.js"

function maskSeed({ width, height, mask }) {
  let hash = hashed(width, height)
  for (let index = 0; index < mask.length; index++) if (mask[index]) hash = hashed(hash, index)
  return hash
}

function clearance({ width, height, mask }) {
  const reach = new Uint16Array(width * height)
  const get = (x, y) => x >= 0 && y >= 0 && x < width && y < height ? reach[y * width + x] : 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (mask[y * width + x]) reach[y * width + x] = Math.min(get(x - 1, y), get(x - 1, y - 1), get(x, y - 1), get(x + 1, y - 1)) + 1
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) if (mask[y * width + x]) reach[y * width + x] = Math.min(reach[y * width + x], get(x + 1, y) + 1, get(x + 1, y + 1) + 1, get(x, y + 1) + 1, get(x - 1, y + 1) + 1)
  }
  return reach
}

const SPACING = 5
const DENSEST = 1.5

function apart(dx, dy, halves, spacing) {
  return dx * dx + dy * dy >= spacing * spacing && Math.max(Math.abs(dx), Math.abs(dy)) >= halves + 1
}

export function meteorList(glyph, { amount, size, variance, inset, seed }) {
  const { width, height } = glyph
  const spacing = SPACING * size * (DENSEST / SPACING) ** ((amount - 50) / 50)
  const reach = clearance(glyph)
  const open = (x, y) => reach[y * width + x] > inset
  const starts = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (open(x, y)) starts.push([x, y])
  const next = random(hashed(seed, Math.round(glyph.placedX ?? 0), maskSeed(glyph)))
  for (let index = starts.length - 1; index > 0; index--) {
    const other = Math.floor(next() * (index + 1))
    const kept = starts[index]
    starts[index] = starts[other]
    starts[other] = kept
  }
  const chosen = []
  for (const [x, y] of starts) {
    const side = Math.max(1, Math.round(size * (1 + variance / 100 * (next() * 2 - 1))))
    if (x + side > width || y + side > height) continue
    let fits = true
    for (let row = y; row < y + side && fits; row++) for (let column = x; column < x + side && fits; column++) fits = open(column, row)
    const middle = [x + side / 2, y + side / 2]
    if (fits && chosen.every(([cx, cy, cs]) => apart(cx + cs / 2 - middle[0], cy + cs / 2 - middle[1], (cs + side) / 2, spacing))) chosen.push([x, y, side])
  }
  return chosen
}

export function meteorFaces(glyph, settings, scale, fine) {
  const { width, height } = glyph
  const columns = width * scale
  const rows = height * scale
  const out = new Float32Array(columns * rows)
  for (const [x, y, size] of meteorList(glyph, settings)) {
    const cells = []
    for (let sy = y * scale; sy < (y + size) * scale; sy++) for (let sx = x * scale; sx < (x + size) * scale; sx++) cells.push(sy * columns + sx)
    if (fine && cells.some(cell => !fine[cell])) continue
    for (const cell of cells) out[(rows - 1 - Math.floor(cell / columns)) * columns + cell % columns] = 1
  }
  return out
}
