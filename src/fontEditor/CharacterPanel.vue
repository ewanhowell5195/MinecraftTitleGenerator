<script setup>
  import { computed, ref, shallowRef, watch } from "vue"
  import Button from "../components/Button.vue"
  import Checkbox from "../components/Checkbox.vue"
  import Field from "../components/Field.vue"
  import Icon from "../components/Icon.vue"
  import NumberInput from "../components/NumberInput.vue"
  import { keyName } from "../lib/font/editor/characters.js"
  import { LINE_TYPES, alternateOf, alternateProblem, changeAlternate } from "../lib/font/editor/alternates.js"
  import { inkCount, setGlyph, widthOf } from "../lib/font/editor/glyph.js"
  import { changeGlyph } from "../lib/font/editor/glyphEditing.js"
  import { autoStretch } from "../lib/font/editor/sheet.js"
  import { squaresOf } from "../lib/font/editor/sizes.js"
  import { typedNumber } from "./fields.js"
  import { font, glyph, reshapeSelected, selected, update, updateGlyph } from "./store.js"
  import { templateGlyphs } from "./template.js"

  const width = computed(() => widthOf(font.value, glyph.value))
  const overridden = computed(() => glyph.value.width !== null && glyph.value.width !== font.value.width)
  const fromTemplate = shallowRef(null)
  const imported = computed(() => font.value.imported?.[selected.value] ?? fromTemplate.value)
  const alternate = computed(() => alternateOf(font.value, selected.value))
  const name = ref("")
  const nameError = computed(() => alternate.value && alternateProblem(font.value, { name: name.value, char: alternate.value.char }, alternate.value.key))

  watch(() => alternate.value?.name, current => {
    if (current !== undefined && current !== name.value.trim()) name.value = current
  }, { immediate: true })

  function setName(event) {
    name.value = event.target.value
    if (!nameError.value) update(changeAlternate(font.value, alternate.value.key, { name: name.value }), `${alternate.value.key}.name`)
  }

  function setLine(id, on) {
    const lines = LINE_TYPES.map(type => type.id).filter(type => type === id ? on : alternate.value.default.includes(type))
    update(changeAlternate(font.value, alternate.value.key, { default: lines }))
  }

  let asking = 0

  watch(() => [font.value.template, font.value.height, font.value.width, font.value.letterCase, selected.value], async () => {
    fromTemplate.value = null
    const ask = ++asking
    const char = selected.value
    const glyphs = await templateGlyphs(font.value, [char])
    if (ask === asking) fromTemplate.value = glyphs[char] ?? null
  }, { immediate: true })

  function setNumber(key, event, minimum) {
    const squares = typedNumber(event, squaresOf(font.value, key === "width" ? width.value : glyph.value[key]), value => Number.isInteger(value * font.value.grid) && value * font.value.grid >= minimum)
    if (squares === null) return
    const pixels = squares * font.value.grid
    const next = changeGlyph(font.value, selected.value, { [key]: pixels })
    if (event.type !== "change" && inkCount(next.glyphs[selected.value]) < inkCount(glyph.value)) return
    reshapeSelected({ [key]: pixels }, `${selected.value}.${key}`)
  }

  function resetWidth() {
    reshapeSelected({ width: font.value.width })
  }

  function revert() {
    update(autoStretch(setGlyph(font.value, selected.value, imported.value), [selected.value]))
  }

  function mark() {
    update(autoStretch(font.value, [selected.value]))
  }

  function clearMarks() {
    updateGlyph({ ...glyph.value, stretch: [] })
  }
</script>

<template>
  <div class="flow">
    <h3>{{ keyName(font, selected) }}</h3>
    <Field v-if="alternate" label="Name" :error="nameError || ''">
      <input type="text" maxlength="40" :value="name" aria-label="Alternate name" @input="setName" @change="name = alternate.name">
    </Field>
    <Field v-if="alternate" group label="On by default for" hint="Each line can still turn it on or off">
      <Checkbox v-for="type of LINE_TYPES" :key="type.id" :label="type.label" :model-value="alternate.default.includes(type.id)" @update:model-value="setLine(type.id, $event)" />
    </Field>
    <Field group label="Width">
      <div class="input-row">
        <NumberInput min="1" :value="squaresOf(font, width)" aria-label="Character width" @input="setNumber('width', $event, 1)" @change="setNumber('width', $event, 1)" />
        <Button v-if="overridden" v-tooltip="`Go back to the default width of ${squaresOf(font, font.width)}`" @click="resetWidth">Use default</Button>
        <span v-else class="hint">Default width</span>
      </div>
    </Field>
    <div class="pair">
      <Field label="Rows above topline">
        <NumberInput min="0" :value="squaresOf(font, glyph.above)" @input="setNumber('above', $event, 0)" @change="setNumber('above', $event, 0)" />
      </Field>
      <Field label="Rows below baseline">
        <NumberInput min="0" :value="squaresOf(font, glyph.below)" @input="setNumber('below', $event, 0)" @change="setNumber('below', $event, 0)" />
      </Field>
    </div>
    <p class="hint">Height is set for the whole font. For tall or hanging characters, add rows here instead.</p>

    <h3>Stretch zones</h3>
    <p class="hint">Marked rows are the ones that stretch when text is arced, so choose straight parts that won't look odd taller. Shift-click marks every row from the last one you clicked. {{ glyph.stretch.length ? `${glyph.stretch.length} ${glyph.stretch.length === 1 ? "row" : "rows"} marked.` : "No rows marked, so they're marked automatically when you submit the font." }}</p>
    <div class="row">
      <Button @click="mark"><template #icon><Icon name="wand" :size="14" /></template>Mark automatically</Button>
      <Button :disabled="!glyph.stretch.length" @click="clearMarks">Clear</Button>
    </div>

    <template v-if="imported">
      <h3>Imported shape</h3>
      <Button @click="revert"><template #icon><Icon name="reset" :size="14" /></template>Back to the imported character</Button>
    </template>
  </div>
</template>

<style scoped>
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: end;
    gap: 10px;
  }
</style>
