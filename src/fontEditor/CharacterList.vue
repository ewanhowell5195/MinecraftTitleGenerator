<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
  import Button from "../components/Button.vue"
  import ContextMenu from "../components/ContextMenu.vue"
  import Field from "../components/Field.vue"
  import Icon from "../components/Icon.vue"
  import NavTabs from "../components/NavTabs.vue"
  import Dialog from "../components/Dialog.vue"
  import Tile from "../components/Tile.vue"
  import TileGrid from "../components/TileGrid.vue"
  import { vLongPress } from "../components/composables/events.js"
  import { SPACE_CHAR, addCharacters, canDelete, characterLabel, characterName, keyLabel, keyName, removeCharacter } from "../lib/font/editor/characters.js"
  import { addAlternate, addCreeper, alternateOf, alternateProblem, changeAlternate, hasCreeper, removeAlternate } from "../lib/font/editor/alternates.js"
  import { glyphOf, isBlank, setGlyph } from "../lib/font/editor/glyph.js"
  import { CREEPER } from "../lib/font/order.js"
  import CharacterBrowser from "./CharacterBrowser.vue"
  import GlyphThumb from "./GlyphThumb.vue"
  import { alternateKeys, arrowsMove, characterTab, characters, clipboard, copyGlyph, font, pasteGlyph, selected, tabKeys, typing, update } from "./store.js"
  import { templateFamily, templateGlyphs, templateSource, withTemplateGlyphs } from "./template.js"

  const ARROWS = { ArrowLeft: -1, ArrowRight: 1 }

  const context = ref(null)
  const list = ref(null)
  const section = ref(null)
  const CASE_HINTS = { both: "Letters are added as both a capital and a lowercase version.", upper: "Letters are added as capitals.", lower: "Letters are added as lowercase." }

  const adding = ref(false)
  const typed = ref("")
  const field = ref(null)

  const typedCharacters = computed(() => addCharacters(font.value, typed.value.replace(/ /g, "")))
  const newCharacters = computed(() => typedCharacters.value.added)
  const refusedNote = computed(() => {
    const codes = typedCharacters.value.refused.map(char => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`)
    return codes.length ? `${codes.join(", ")} can't be added, as combining marks and invisible characters have nothing to draw.` : ""
  })
  const addingHint = computed(() => {
    if (!typed.value.trim()) return `Type one or more characters. ${CASE_HINTS[font.value.letterCase]}`
    if (newCharacters.value.length) return `Adds ${newCharacters.value.map(char => characterLabel(char, font.value.letterCase)).join(" ")}${refusedNote.value ? `. ${refusedNote.value}` : ""}`
    return refusedNote.value || "Those are all in the font already."
  })

  const blanks = computed(() => tabKeys.value.filter(char => isBlank(glyphOf(font.value, char))).length)
  const status = computed(() => !tabKeys.value.length ? "None yet" : blanks.value ? `${blanks.value} still blank` : "All drawn")
  const tabs = computed(() => [{ id: "characters", label: "Characters", keys: characters.value }, { id: "alternates", label: "Alternates", keys: alternateKeys.value }].map(({ keys, ...tab }) => ({ ...tab, alert: blankHint(keys.filter(char => isBlank(glyphOf(font.value, char))).length) })))

  function blankHint(count) {
    return count ? `${count} still blank` : null
  }

  const editing = ref(null)
  const alternateField = ref(null)
  const alternateError = computed(() => editing.value && alternateProblem(font.value, editing.value, editing.value.key, char => characters.value.includes(char)))

  watch(characterTab, () => {
    if (!tabKeys.value.includes(selected.value) && tabKeys.value.length) selected.value = tabKeys.value[0]
  })

  function tooltipOf(char) {
    if (alternateOf(font.value, char)) return keyName(font.value, char)
    return characterName(char, font.value.letterCase) === characterLabel(char, font.value.letterCase) ? null : characterName(char, font.value.letterCase)
  }

  async function editAlternate(key = null) {
    const alternate = key && alternateOf(font.value, key)
    editing.value = alternate ? { key, name: alternate.name, char: alternate.char } : { key: null, name: "", char: "" }
    await nextTick()
    alternateField.value?.focus()
  }

  function confirmAlternate() {
    if (alternateError.value) return
    const { key, ...changes } = editing.value
    editing.value = null
    if (key) return update(changeAlternate(font.value, key, changes))
    const added = addAlternate(font.value, changes)
    update(added.font)
    selected.value = added.key
  }

  function addCreeperFace() {
    update(addCreeper(font.value))
    selected.value = CREEPER
  }

  function alternateMenu(event, key) {
    selected.value = key
    context.value = { at: { x: event.clientX, y: event.clientY }, items: [
      { icon: "pencil", label: "Edit", action: () => editAlternate(key) },
      { icon: "copy", label: "Copy", action: () => copyGlyph(key) },
      { icon: "paste", label: "Paste", disabled: !clipboard.value, action: () => pasteGlyph(key) },
      { divider: true },
      { icon: "trash", label: "Delete", danger: true, action: () => removeAlternateKey(key) }
    ] }
  }

  function removeAlternateKey(key) {
    const index = alternateKeys.value.indexOf(key)
    update(removeAlternate(font.value, key))
    if (selected.value === key) selected.value = alternateKeys.value[Math.min(index, alternateKeys.value.length - 1)] ?? characters.value[0]
  }

  const browsing = ref(null)

  function inFont(char) {
    return !addCharacters(font.value, char).added.length
  }

  async function openBrowser() {
    const template = font.value.template
    browsing.value = { template, source: await templateSource(template) }
  }

  function pickFromTemplate(chars) {
    browsing.value = null
    add(chars.join(""))
  }

  function menu(event, char) {
    selected.value = char
    const items = [
      { icon: "copy", label: "Copy", action: () => copyGlyph(char) },
      { icon: "paste", label: "Paste", disabled: !clipboard.value, action: () => pasteGlyph(char) }
    ]
    if (canDelete(font.value, char) && characters.value.length > 1) items.push({ divider: true }, { icon: "trash", label: "Delete", danger: true, action: () => remove(char) })
    context.value = { at: { x: event.clientX, y: event.clientY }, items }
  }

  function remove(char) {
    const index = characters.value.indexOf(char)
    update(removeCharacter(font.value, char))
    if (selected.value === char) selected.value = characters.value[Math.min(index, characters.value.length - 1)]
  }

  async function add(text) {
    const { font: next, added } = addCharacters(font.value, text)
    if (!added.length) return
    const before = font.value
    const restored = added.reduce((result, char) => result.glyphs[char] || !result.imported?.[char] ? result : setGlyph(result, char, result.imported[char]), next)
    const generated = await templateGlyphs(restored, added.filter(char => !restored.glyphs[char]))
    if (font.value !== before) return
    update(withTemplateGlyphs(restored, generated))
    selected.value = added[0]
  }

  async function openAdding() {
    typed.value = ""
    adding.value = true
    await nextTick()
    field.value?.focus()
  }

  function confirmAdding() {
    if (!newCharacters.value.length) return
    adding.value = false
    add(newCharacters.value.join(""))
  }

  function perRow() {
    const tiles = Array.from(list.value?.$el.children ?? [])
    const count = tiles.filter(tile => tile.offsetTop === tiles[0]?.offsetTop).length
    return count === tiles.length ? 0 : Math.max(1, count)
  }

  function reveal() {
    list.value?.$el.children[tabKeys.value.indexOf(selected.value)]?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }

  async function key(event) {
    if (arrowsMove.value !== "list" || adding.value || editing.value || context.value || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return
    const step = ARROWS[event.key] ?? { ArrowUp: -perRow(), ArrowDown: perRow() }[event.key]
    if (!step) return
    event.preventDefault()
    const chars = tabKeys.value
    const next = chars[Math.min(chars.length - 1, Math.max(0, chars.indexOf(selected.value) + step))]
    if (next === undefined || next === selected.value) return
    selected.value = next
    await nextTick()
    reveal()
  }

  function touched(event) {
    if (event.target instanceof Element && event.target.closest("[role=menu]")) return
    arrowsMove.value = section.value?.contains(event.target) ? "list" : "drawing"
  }

  onMounted(() => {
    addEventListener("keydown", key)
    addEventListener("pointerdown", touched, true)
    reveal()
  })
  onBeforeUnmount(() => {
    removeEventListener("keydown", key)
    removeEventListener("pointerdown", touched, true)
  })

  function addMenu(event) {
    const box = event.currentTarget.getBoundingClientRect()
    if (characterTab.value === "alternates") {
      if (hasCreeper(font.value)) return editAlternate()
      context.value = { at: { x: box.left, y: box.bottom + 4 }, items: [{ icon: "creeper", label: "Creeper face", action: addCreeperFace }, { icon: "text", label: "Another character", action: () => editAlternate() }] }
      return
    }
    const items = []
    if (!font.value.defineSpace) items.push({ icon: "space", label: "Space", action: () => add(SPACE_CHAR) })
    const others = [{ icon: "text", label: "Type characters", action: openAdding }]
    if (font.value.template) others.unshift({ icon: "font", label: `From ${font.value.template.name}`, action: openBrowser })
    if (!items.length && others.length === 1) return openAdding()
    if (items.length) items.push({ divider: true })
    items.push(...others)
    context.value = { at: { x: box.left, y: box.bottom + 4 }, items }
  }
</script>

<template>
  <section ref="section" class="characters">
    <NavTabs class="tabs" v-model="characterTab" :tabs="tabs" />
    <header>
      <span v-if="characterTab === 'alternates'" class="hint">Other versions of characters that each line can turn on.</span>
      <span class="hint">{{ status }}</span>
    </header>
    <TileGrid ref="list" class="list" small :min="52">
      <Tile v-for="char of tabKeys" :key="char" small :label="keyLabel(font, char)" aspect="auto" :selected="selected === char" :tooltip="tooltipOf(char)" @pick="selected = char" v-long-press @contextmenu.prevent="characterTab === 'alternates' ? alternateMenu($event, char) : menu($event, char)">
        <template #picture><GlyphThumb :font="font" :glyph="glyphOf(font, char)" /></template>
      </Tile>
      <button type="button" class="add" v-tooltip="characterTab === 'alternates' ? 'Add an alternate' : 'Add a character'" :aria-label="characterTab === 'alternates' ? 'Add an alternate' : 'Add a character'" @click="addMenu"><Icon name="plus" :size="20" /></button>
    </TileGrid>
    <ContextMenu :items="context?.items" :at="context?.at" @close="context = null" />
    <Dialog v-if="adding" title="Add characters" close-title="Cancel" dismissable @close="adding = false">
      <form class="dialog-body" @submit.prevent="confirmAdding">
        <Field label="Characters">
          <input ref="field" v-model="typed" type="text" placeholder="eg ä ö ü" aria-label="Characters to add">
        </Field>
        <p class="hint">{{ addingHint }}</p>
        <div class="dialog-actions">
          <Button @click="adding = false">Cancel</Button>
          <Button primary type="submit" :disabled="!newCharacters.length">Add</Button>
        </div>
      </form>
    </Dialog>
    <Dialog v-if="editing" :title="editing.key ? `Edit ${keyName(font, editing.key)}` : 'Add an alternate'" close-title="Cancel" dismissable @close="editing = null">
      <form class="dialog-body" @submit.prevent="confirmAlternate">
        <Field label="Character" hint="The character this is another version of">
          <input ref="alternateField" v-model="editing.char" type="text" maxlength="2" placeholder="eg a" aria-label="Character" :disabled="editing.key === CREEPER">
        </Field>
        <Field label="Name" hint="Shown on each line's toggle">
          <input v-model="editing.name" type="text" maxlength="40" placeholder="eg Round A" aria-label="Name" :disabled="editing.key === CREEPER">
        </Field>
        <p v-if="alternateError && (editing.char || editing.name)" class="hint bad">{{ alternateError }}</p>
        <div class="dialog-actions">
          <Button @click="editing = null">Cancel</Button>
          <Button primary type="submit" :disabled="!!alternateError">{{ editing.key ? "Save" : "Add" }}</Button>
        </div>
      </form>
    </Dialog>
    <CharacterBrowser v-if="browsing" :title="`Add from ${browsing.template.name}`" :source="browsing.source" :family="templateFamily(browsing.template)" :letter-case="font.letterCase" :locked="inFont" action="Add characters" @pick="pickFromTemplate" @close="browsing = null" />
  </section>
</template>

<style scoped>
  .characters {
    display: flex;
    flex-direction: column;
    background: var(--surface);
  }

  .tabs {
    flex: none;
    padding: 0 12px;
  }

  header {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 12px;
  }

  .list {
    flex: 1;
    align-content: start;
    overflow-y: auto;
    padding: 0 12px 12px;
  }

  .add {
    align-self: stretch;
    width: 100%;
    aspect-ratio: 1;
    padding: 0;
    color: var(--muted);
    background: transparent;
    border: 2px dashed var(--line-strong);
    user-select: none;
  }

  .add:hover {
    color: var(--text);
  }

  @media (max-width: 1000px) {
    header {
      padding: 10px 16px 6px;
    }

    .characters .list {
      grid-template-columns: none;
      grid-auto-flow: column;
      grid-auto-columns: 52px;
      overflow-x: auto;
      overflow-y: hidden;
      padding: 0 16px 10px;
      overscroll-behavior-x: contain;
      scroll-padding: 0 16px;
    }
  }
</style>
