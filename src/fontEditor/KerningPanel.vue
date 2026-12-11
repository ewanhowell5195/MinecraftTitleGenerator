<script setup>
  import { computed, ref } from "vue"
  import Button from "../components/Button.vue"
  import Icon from "../components/Icon.vue"
  import { collisionAmount, pairRank, suggestKerning } from "../lib/font/kerning.js"
  import { normalise } from "../lib/geometry/layout.js"
  import Segments from "../components/Segments.vue"
  import Slider from "../components/Slider.vue"
  import Tile from "../components/Tile.vue"
  import TileGrid from "../components/TileGrid.vue"
  import { keyLabel } from "../lib/font/editor/characters.js"
  import { alternateOf } from "../lib/font/editor/alternates.js"
  import PairView from "./PairView.vue"
  import { unkernedFont } from "./textCanvas.js"
  import { usePaged } from "../components/composables/paged.js"
  import { font, kerningFilter as filter, update } from "./store.js"

  const FILTERS = [{ id: "all", label: "Everything", ranks: [0, 1, 2, 3, 4] }, { id: "letters", label: "Letters", ranks: [0] }, { id: "numbers", label: "Numbers", ranks: [1, 2] }, { id: "symbols", label: "Symbols", ranks: [3, 4] }]

  const custom = ref("")
  const customError = ref("")
  const search = ref("")

  const parsed = computed(() => unkernedFont(font.value))
  const unit = computed(() => font.value.grid * font.value.density)
  const limits = computed(() => {
    const { glyphs, border } = parsed.value
    const found = new Map()
    return pair => found.has(pair) ? found.get(pair) : found.set(pair, collisionAmount(glyphs, pair, border)).get(pair)
  })
  const query = computed(() => {
    const text = search.value.replace(/\s/g, "")
    return new Set(Array.from(normalise(text, parsed.value.multicase)).concat(Array.from(text)))
  })
  const allPairs = computed(() => Object.entries(font.value.kerning).map(pairRow).sort((a, b) => pairRank(a.pair) - pairRank(b.pair) || a.pair.localeCompare(b.pair)))
  const pairs = computed(() => allPairs.value.filter(({ pair }) => matches(pair)))

  function pairRow([pair, amount]) {
    const limit = limits.value(pair)
    return { pair, amount, max: limit ?? 0, top: Math.max(limit ?? 0, amount), past: limit !== null && amount > limit }
  }

  function matches(pair) {
    return !query.value.size || Array.from(pair).concat(Array.from(pairLabel(pair))).some(char => query.value.has(char))
  }

  const everySuggestion = computed(() => suggestKerning(parsed.value.glyphs, { capHeight: parsed.value.capHeight, unit: unit.value, border: parsed.value.border }))
  const suggestedAmounts = computed(() => new Map(everySuggestion.value.map(({ pair, amount }) => [pair, amount])))
  const allSuggestions = computed(() => everySuggestion.value.filter(({ pair }) => !(pair in font.value.kerning)))
  const suggestions = computed(() => {
    const { ranks } = FILTERS.find(item => item.id === filter.value)
    return allSuggestions.value.filter(({ pair }) => ranks.includes(pairRank(pair)) && matches(pair))
  })

  const { shown: shownPairs, more: morePairs, end: pairsEnd } = usePaged(pairs, 30, () => search.value)
  const { shown: shownSuggestions, more: moreSuggestions, end: suggestionsEnd } = usePaged(suggestions, 90, () => [search.value, filter.value])

  function pairLabel(pair) {
    return Array.from(pair, char => keyLabel(font.value, char)).join("")
  }

  function alternateNames(pair) {
    const names = Array.from(pair, char => alternateOf(font.value, char)?.name).filter(Boolean)
    return names.length ? Array.from(new Set(names)).join(" and ") : null
  }

  function setKerning(changes, key = null) {
    const kerning = { ...font.value.kerning }
    for (const [pair, amount] of Object.entries(changes)) {
      if (amount) kerning[pair] = amount
      else delete kerning[pair]
    }
    update({ ...font.value, kerning }, key)
  }

  function setAmount(pair, wanted, max) {
    const value = Math.min(max, Math.max(0, wanted))
    if (Number.isInteger(value)) update({ ...font.value, kerning: { ...font.value.kerning, [pair]: value } }, `kerning.${pair}`)
  }

  function remove(pair) {
    setKerning({ [pair]: 0 })
  }

  function addCustom() {
    const chars = Array.from(normalise(custom.value, parsed.value.multicase))
    if (chars.length !== 2) {
      customError.value = "Type exactly two characters."
      return
    }
    const pair = chars.join("")
    if (!parsed.value.glyphs[chars[0]]?.width || !parsed.value.glyphs[chars[1]]?.width) {
      customError.value = "Draw both characters first."
      return
    }
    customError.value = ""
    custom.value = ""
    if (!(pair in font.value.kerning)) update({ ...font.value, kerning: { ...font.value.kerning, [pair]: Math.min(suggestedAmounts.value.get(pair) ?? unit.value, limits.value(pair) ?? 0) } })
  }

  function addAll() {
    setKerning(Object.fromEntries(suggestions.value.map(({ pair, amount }) => [pair, amount])))
  }
</script>

<template>
  <div class="kerning">
    <div class="input-row">
      <input v-model="search" type="text" placeholder="Filter by characters, eg minecraft" aria-label="Search pairs" spellcheck="false">
    </div>
    <div class="columns">
      <section class="flow">
        <h3>Your pairs</h3>
        <p class="hint">Each pair is pulled closer together by its amount, in pixels.</p>
        <form class="input-row" @submit.prevent="addCustom">
          <input v-model="custom" type="text" maxlength="4" placeholder="Any two characters" aria-label="Pair to add">
          <Button type="submit"><template #icon><Icon name="plus" :size="14" /></template>Add pair</Button>
        </form>
        <p v-if="customError" class="hint bad">{{ customError }}</p>
        <p v-if="!allPairs.length" class="hint">None yet. Add some from the suggestions, or type your own.</p>
        <p v-else-if="!pairs.length" class="hint">None of your pairs match this search.</p>
        <div v-else class="rows list">
          <div v-for="{ pair, amount, max, top, past } of shownPairs" :key="pair" class="pair-row">
            <div class="picture"><PairView :parsed="parsed" :pair="pair" :amount="amount" :width="200" :height="88" :max-scale="6" /></div>
            <div class="tools">
              <div class="head">
                <span class="pair-name" v-tooltip="alternateNames(pair)">{{ pairLabel(pair) }}</span>
                <div class="spacer"></div>
                <Button ghost v-if="suggestedAmounts.has(pair) && suggestedAmounts.get(pair) !== amount" v-tooltip="`Reset to the suggested ${suggestedAmounts.get(pair)}`" :aria-label="`Reset ${pairLabel(pair)} to the suggested ${suggestedAmounts.get(pair)}`" @click="setAmount(pair, suggestedAmounts.get(pair), top)"><template #icon><Icon name="reset" :size="16" /></template></Button>
                <Button ghost v-tooltip="`Remove ${pairLabel(pair)}`" :aria-label="`Remove ${pairLabel(pair)}`" @click="remove(pair)"><template #icon><Icon name="close" :size="16" /></template></Button>
              </div>
              <Slider v-if="top" label="Closer by" :min="0" :max="top" :model-value="amount" @update:model-value="setAmount(pair, $event, top)" />
              <span v-else class="hint">These characters already touch, so they can't move any closer. Pairs at 0 aren't saved.</span>
              <span v-if="past" class="hint bad">Pushes these characters into each other, so the font can't be submitted. Use {{ max }} or less.</span>
            </div>
          </div>
          <div v-if="morePairs" ref="pairsEnd" class="end"></div>
        </div>
      </section>

      <section class="flow">
        <h3>Suggested</h3>
        <p class="hint">Pairs whose shapes leave room to move closer. Click one to add it.</p>
        <div class="row toolbar">
          <Segments class="grow" v-model="filter" :options="FILTERS.map(item => ({ value: item.id, label: item.label }))" />
          <Button :disabled="!suggestions.length" @click="addAll">Add all {{ suggestions.length }}</Button>
        </div>
        <p v-if="!suggestions.length" class="hint">No suggestions here.</p>
        <TileGrid v-else class="list" :min="140">
          <Tile v-for="{ pair, amount } of shownSuggestions" :key="pair" :label="pairLabel(pair)" :tooltip="`${alternateNames(pair) ? `${alternateNames(pair)}. ` : ''}Add, ${amount} closer`" @pick="setKerning({ [pair]: amount })">
            <template #picture><span class="pair-picture"><PairView :parsed="parsed" :pair="pair" :amount="amount" /></span></template>
          </Tile>
          <div v-if="moreSuggestions" ref="suggestionsEnd" class="end"></div>
        </TileGrid>
      </section>
    </div>
  </div>
</template>

<style scoped>
  .kerning {
    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
  }

  .columns {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 28px;
  }

  .columns > section {
    min-height: 0;
  }

  .columns > section > * {
    flex: none;
  }

  .columns > section > .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    align-content: start;
  }

  .pair-picture {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    background: var(--checker);
  }

  .picture {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 216px;
    height: 104px;
    background: var(--checker);
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .pair-row {
    display: flex;
    gap: 14px;
    padding: 10px;
    background: var(--card);
  }

  .tools {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 14px;
    min-width: 0;
  }

  .head {
    display: flex;
    align-items: center;
  }

  .pair-name {
    font-size: var(--font-md);
    font-weight: 600;
  }

  .end {
    flex: none;
    grid-column: 1 / -1;
    height: 1px;
  }

  .toolbar {
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (max-width: 900px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
    }

    .columns > section > .list {
      max-height: 70svh;
    }
  }

  @media (max-width: 520px) {
    .pair-row {
      flex-direction: column;
      gap: 10px;
    }

    .picture {
      width: 100%;
    }
  }
</style>
