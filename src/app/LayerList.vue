<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
  import { isPlainClick, vLongPress } from "../components/composables/events.js"
  import { namingForShare, namingPreset } from "../lib/presets/savingPreset.js"
  import { PRESETS_PATH } from "../lib/presets/presetPath.js"
  import { openPresetsPage } from "../lib/state/presetsPage.js"
  import { dropPreview, renderPreview } from "./previews.js"
  import { clampedSpot, followPointer, useReorderDrag } from "../components/composables/reorder.js"
  import { TYPES } from "../lib/settings/defaults.js"
  import { addObject, addShape, duplicateLine, lineHidden, lineText, lines, removeLine, removeObject, runtime, scene, select, selectGroup, toggleLine, wordText } from "../lib/state/scene.js"
  import { view } from "../lib/state/view.js"
  import { userBusy } from "../lib/state/activity.js"
  import ContextMenu from "../components/ContextMenu.vue"
  import Icon from "../components/Icon.vue"
  import LayerThumb from "./LayerThumb.vue"
  import SavePresetDialog from "./presets/SavePresetDialog.vue"
  import ReportDialog from "../issues/ReportDialog.vue"
  import { askedToReport } from "../lib/issues/issuesApi.js"

  const reporting = ref(false)

  onMounted(() => (reporting.value = askedToReport()))

  const SETTLE = 150
  const BUDGET = 12

  const rendered = new Map()
  const queued = new Set()
  const seen = new Set()
  const watched = new Map()
  let timer = null
  let sightings = null

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(flush, SETTLE)
  }

  function showSeen(entries) {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const id = watched.get(entry.target)
      watched.delete(entry.target)
      sightings.unobserve(entry.target)
      if (seen.has(id)) continue
      seen.add(id)
      if (rendered.get(id)) {
        queued.add(id)
        schedule()
      }
    }
  }

  function sight(element, id) {
    sightings ??= new IntersectionObserver(showSeen, { rootMargin: "200px" })
    watched.set(element, id)
    sightings.observe(element)
    return () => {
      watched.delete(element)
      sightings.unobserve(element)
    }
  }

  function flush() {
    if (userBusy()) {
      timer = setTimeout(flush, SETTLE)
      return
    }
    timer = null
    const start = performance.now()
    for (const id of queued) {
      queued.delete(id)
      if (!seen.has(id)) continue
      const state = runtime[id]
      if (state?.preview && state.transform) renderPreview(id, { ...state.preview, transform: state.transform })
      else dropPreview(id)
      if (queued.size && performance.now() - start > BUDGET) {
        timer = setTimeout(flush)
        return
      }
    }
  }

  watch(() => scene.objects.map(object => [object.id, runtime[object.id]]), list => {
    const ids = new Set(list.map(([id]) => id))
    for (const [id, state] of list) {
      const key = state && [state.preview?.built, state.preview?.outline, state.transform]
      const last = rendered.get(id)
      if (key && last && key.every((part, at) => part === last[at])) continue
      rendered.set(id, key)
      if (!key) continue
      queued.add(id)
    }
    for (const id of rendered.keys()) {
      if (ids.has(id)) continue
      rendered.delete(id)
      seen.delete(id)
      dropPreview(id)
    }
    if (queued.size) schedule()
  }, { immediate: true })

  const rows = computed(() => lines().map(words => ({ key: words[0].group === null ? `object-${words[0].id}` : `group-${words[0].group}`, group: words[0].group, words })))

  function selected(object) {
    if (view.render || view.camera) return false
    return scene.selectedGroup === null ? scene.selected === object.id : object.group === scene.selectedGroup
  }

  function groupSelected(row) {
    return !view.render && !view.camera && scene.selectedGroup === row.group
  }

  function label(object) {
    return wordText(object) || "(empty)"
  }

  function lineLabel(row) {
    return lineText(row.words[0]) || "(empty)"
  }

  function showEditor() {
    view.render = false
    view.camera = false
  }

  function pick(object) {
    if (dropped) return
    select(object)
    showEditor()
  }

  function pickGroup(group) {
    if (dropped) return
    selectGroup(group)
    showEditor()
  }

  const list = ref(null)
  const { dragged, press } = useReorderDrag({ begin, point: along, reorder, follow, release })
  let dropped = false

  function along(event, drag) {
    return drag.vertical ? event.clientY : event.clientX
  }

  function edge(element, drag) {
    const rect = element.getBoundingClientRect()
    return drag.vertical ? rect.top : rect.left
  }

  function centre(element, drag) {
    const rect = element.getBoundingClientRect()
    return drag.vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2
  }

  function size(element, drag) {
    return drag.vertical ? element.offsetHeight : element.offsetWidth
  }

  function area(drag) {
    return drag.object ? drag.lifted.parentElement : list.value
  }

  function spot(drag) {
    return drag.vertical ? [null, drag.point - drag.grab] : [drag.point - drag.grab, null]
  }

  function target(drag) {
    return clampedSpot(drag.lifted, area(drag), spot(drag))[drag.vertical ? 1 : 0]
  }

  function follow(drag) {
    followPointer(drag.lifted, area(drag), spot(drag))
  }

  function slot(elements, from, drag) {
    const start = target(drag)
    const end = start + size(drag.lifted, drag)
    return elements.filter((element, index) => index !== from && centre(element, drag) < (index < from ? start : end)).length
  }

  function begin(event, row, object) {
    const element = event.currentTarget
    const lifted = object || row.group === null ? element : element.parentElement
    const drag = { id: object?.id ?? row.key, key: row.key, object, element, lifted, vertical: getComputedStyle(list.value).flexDirection === "column" }
    drag.grab = along(event, drag) - edge(lifted, drag)
    return drag
  }

  function moved(items, from, to) {
    const order = items.slice()
    order.splice(to, 0, order.splice(from, 1)[0])
    return order
  }

  function reorder(drag) {
    if (drag.object) {
      const row = rows.value.find(item => item.words.includes(drag.object))
      const from = row.words.indexOf(drag.object)
      const to = slot(Array.from(drag.element.parentElement.querySelectorAll(":scope > .layer")), from, drag)
      if (to === from) return
      const order = moved(row.words, from, to)
      scene.objects = rows.value.flatMap(item => item === row ? order : item.words)
      return
    }
    const from = rows.value.findIndex(item => item.key === drag.key)
    const elements = Array.from(list.value.querySelectorAll(":scope > [data-row]"), element => element.classList.contains("single") ? element.firstElementChild : element)
    const to = slot(elements, from, drag)
    if (to === from) return
    scene.objects = moved(rows.value, from, to).flatMap(item => item.words)
  }

  function release(drag, active) {
    if (active) {
      dropped = true
      setTimeout(() => (dropped = false))
    }
    drag.lifted.style.transform = ""
  }

  function add() {
    addObject()
    showEditor()
  }

  function addShapeLine() {
    addShape()
    showEditor()
  }

  const context = ref(null)

  function shift(row, by) {
    const index = rows.value.indexOf(row)
    scene.objects = moved(rows.value, index, index + by).flatMap(item => item.words)
  }

  function menu(event, row, object) {
    if (object) pick(object)
    else if (row.group === null) pick(row.words[0])
    else pickGroup(row.group)
    const lead = row.words[0]
    const index = rows.value.indexOf(row)
    const noun = row.group === null ? "" : " line"
    const hidden = lineHidden(lead)
    const items = [
      { label: `${hidden ? "Show" : "Hide"}${noun}`, icon: hidden ? "eye" : "hidden", action: () => toggleLine(lead) },
      { label: `Duplicate${noun}`, icon: "copy", action: () => duplicateLine(lead) },
      { label: `Move${noun} up`, icon: "up", disabled: index === 0, action: () => shift(row, -1) },
      { label: `Move${noun} down`, icon: "down", disabled: index === rows.value.length - 1, action: () => shift(row, 1) },
      { divider: true }
    ]
    if (object) items.splice(1, 0, { label: object.hidden ? "Show word" : "Hide word", icon: object.hidden ? "eye" : "hidden", action: () => (object.hidden = !object.hidden) })
    if (object) items.push({ label: "Delete word", icon: "close", danger: true, action: () => removeObject(object) })
    items.push({ label: `Delete${noun}`, icon: "trash", danger: true, action: () => removeLine(lead) })
    context.value = { at: { x: event.clientX, y: event.clientY }, items }
  }

  function openPresets(event) {
    if (!isPlainClick(event)) return
    event.preventDefault()
    openPresetsPage()
  }

  const rowRail = ref(false)
  let railQuery = null
  function railWidth() {
    rowRail.value = railQuery.matches
  }

  onMounted(() => {
    railQuery = matchMedia("(max-width: 800px)")
    railQuery.addEventListener("change", railWidth)
    railWidth()
  })

  function railTip(text, classes) {
    if (!rowRail.value) return { text, prefer: "right", tooltipClass: `rail-tip ${classes}` }
    const short = rows.value.every(row => row.group !== null)
    return { text, prefer: "above", tooltipClass: `rail-tip ${classes} rail-row${short ? " rail-short" : ""}` }
  }

  onBeforeUnmount(() => {
    clearTimeout(timer)
    sightings?.disconnect()
    railQuery?.removeEventListener("change", railWidth)
  })
</script>

<template>
  <nav class="layers">
    <a class="rail-button" :href="PRESETS_PATH" @click="openPresets">
      <Icon name="bookmark" :size="20" />
      <span>Presets</span>
    </a>
    <div class="divider"></div>
    <div ref="list" class="list" :class="{ dragging: dragged !== null }" @dragstart.prevent>
      <div v-for="row of rows" :key="row.key" :data-row="row.key" :class="row.group === null ? 'single' : { group: true, selected: groupSelected(row), hidden: lineHidden(row.words[0]), dragged: dragged === row.key }">
        <div v-if="row.group !== null" class="head" tabindex="0" role="button" :aria-label="`${lineLabel(row)} line`" :aria-pressed="groupSelected(row)" @pointerdown="press($event, row, null)" @click="pickGroup(row.group)" v-long-press @contextmenu.prevent="menu($event, row, null)" @keydown.enter="pickGroup(row.group)" @keydown.space.prevent="pickGroup(row.group)" v-tooltip="railTip(`${lineLabel(row)} (${TYPES[row.words[0].type].name})`, 'rail-head')">
          <Icon name="layers" :size="14" />
        </div>
        <div class="layer" v-for="object of row.words" :key="object.id" tabindex="0" role="button" :aria-pressed="selected(object)" @pointerdown="press($event, row, row.group === null ? null : object)" @click="pick(object)" v-long-press @contextmenu.prevent="menu($event, row, row.group === null ? null : object)" @keydown.enter="pick(object)" @keydown.space.prevent="pick(object)" :class="{ selected: selected(object), hidden: object.hidden, dragged: dragged === object.id || dragged === row.key && row.group === null }" v-tooltip="railTip(`${label(object)} (${TYPES[object.type].name})`, row.group === null ? 'thumb-tip' : 'thumb-tip rail-word')">
          <LayerThumb :id="object.id" :sight="sight" />
          <span class="name ellipsis">{{ label(object) }}</span>
        </div>
      </div>
      <button class="add" @click="add" v-tooltip="railTip('Add text', 'rail-add')" aria-label="Add text">
        <Icon name="letter" :size="18" />
      </button>
      <button class="add" @click="addShapeLine" v-tooltip="railTip('Add shape', 'rail-add')" aria-label="Add shape">
        <Icon name="star" :size="18" />
      </button>
    </div>
    <div class="divider"></div>
    <button class="render rail-button" :class="{ selected: view.camera }" @click="view.camera = true; view.render = false">
      <Icon name="camera" :size="20" />
      <span>Camera</span>
    </button>
    <button class="render rail-button" :class="{ selected: view.render }" @click="view.render = true; view.camera = false">
      <Icon name="image" :size="20" />
      <span>Render</span>
    </button>
    <button class="report rail-button" @click="reporting = true">
      <Icon name="bug" :size="20" />
      <span>Report</span>
    </button>
    <ReportDialog v-if="reporting" @close="reporting = false" />
    <ContextMenu :items="context?.items" :at="context?.at" @close="context = null" />
    <SavePresetDialog v-if="namingPreset !== null" :suggested="namingPreset" :share-only="namingForShare" @close="namingPreset = null" />
  </nav>
</template>

<style scoped>
  .layers {
    grid-area: layers;
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 10px 8px;
    background: var(--bg);
    border-right: 1px solid var(--line);
  }

  .list {
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
  }

  .layer {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 60px;
    cursor: pointer;
  }

  .thumb {
    width: 56px;
    height: 56px;
    background: var(--card);
    border: 1px solid transparent;
    transition: border-color var(--duration), background var(--duration);
  }

  .layer:hover .thumb {
    background: var(--card-hover);
  }

  .layer.selected .thumb {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .thumb.error {
    border-color: var(--danger);
  }

  .layer:focus-visible {
    outline: none;
  }

  .layer:focus-visible .thumb {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .thumb :deep(img) {
    display: block;
    width: 100%;
    height: 100%;
    padding: 4px;
    object-fit: contain;
  }

  .layer.hidden :deep(img) {
    opacity: 0.3;
  }

  .name {
    max-width: 60px;
    font-size: var(--font-xxs);
    font-weight: 600;
    color: var(--faint);
  }

  .layer.selected .name {
    color: var(--text);
  }

  .single {
    display: contents;
  }

  .dragged {
    position: relative;
    z-index: 1;
    background-color: var(--bg);
    box-shadow: var(--drag-shadow);
  }

  .group.selected.dragged {
    background: linear-gradient(var(--accent-soft), var(--accent-soft)), var(--bg);
  }

  .dragging,
  .dragging .layer,
  .dragging .head {
    cursor: grabbing;
  }

  .group {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 60px;
    padding-bottom: 4px;
    border: 1px solid var(--line-strong);
    transition: border-color var(--duration), background var(--duration);
  }

  .group.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .group .layer {
    width: 52px;
  }

  .group .thumb {
    width: 48px;
    height: 48px;
  }

  .group .name {
    max-width: 52px;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: center;
    align-self: stretch;
    height: 22px;
    color: var(--faint);
    background: var(--card);
    cursor: pointer;
  }

  .head:hover {
    color: var(--text);
    background: var(--card-hover);
  }

  .group.selected .head {
    color: var(--accent);
    background: transparent;
  }

  .head:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .group.hidden .head {
    opacity: 0.5;
  }

  .add {
    flex: none;
    width: 56px;
    height: 56px;
    padding: 0;
    color: var(--faint);
    background: transparent;
    border: 2px dashed var(--line-strong);
  }

  .add:hover {
    color: var(--text);
    border-color: var(--accent);
    background: transparent;
  }

  .divider {
    flex: none;
    height: 1px;
    margin: 10px 4px;
    background: var(--line);
  }

  .rail-button {
    flex: none;
    flex-direction: column;
    gap: 5px;
    padding: 10px 2px 8px;
    font-size: var(--font-xs);
    color: var(--faint);
    background: transparent;
  }

  a.rail-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 600;
    text-decoration: none;
    user-select: none;
    transition: background var(--duration), color var(--duration);
  }

  .rail-button:hover {
    color: var(--text);
    background: var(--card);
  }

  .rail-button.selected {
    color: var(--accent);
    background: var(--accent-soft);
  }

  .rail-button + .rail-button {
    margin-top: 6px;
  }

  .layers .report {
    margin-top: auto;
  }

  @media (max-width: 800px) {
    .rail-button + .rail-button {
      margin-top: 0;
      margin-left: 6px;
    }

    .layers .report {
      margin-left: auto;
    }

    .layers {
      flex-direction: row;
      align-items: center;
      padding: 6px 8px;
      border-right: none;
      border-top: 1px solid var(--line);
    }

    .list {
      flex-direction: row;
      overflow-x: auto;
      overflow-y: hidden;
    }

    .layer {
      width: 52px;
    }

    .thumb,
    .add {
      width: 48px;
      height: 48px;
    }

    .name {
      max-width: 52px;
    }

    .group {
      flex-direction: row;
      width: auto;
      padding: 0 4px 0 0;
    }

    .group .layer {
      width: 44px;
    }

    .group .thumb {
      width: 40px;
      height: 40px;
    }

    .group .name {
      max-width: 44px;
    }

    .head {
      flex-direction: column;
      width: 22px;
      height: auto;
    }

    .divider {
      width: 1px;
      height: 44px;
      margin: 0 8px;
    }

    .render {
      padding: 6px 8px;
    }
  }
</style>

<style>
  .easy-tooltip.rail-tip {
    --easy-tooltip-distance: 18px;
  }

  /* these make up how far each item's right edge sits inside a full-width rail thumbnail in LayerList.vue */
  .easy-tooltip.rail-tip.rail-word {
    --easy-tooltip-distance: 22px;
  }

  .easy-tooltip.rail-tip.rail-head {
    --easy-tooltip-distance: 19px;
  }

  .easy-tooltip.rail-tip.rail-add {
    --easy-tooltip-distance: 20px;
  }

  .easy-tooltip.thumb-tip {
    /* half the name line under each thumbnail in LayerList.vue */
    margin-top: -9px;
  }

  .easy-tooltip.rail-tip.rail-row {
    --easy-tooltip-distance: 16px;
    margin-top: 0;
  }

  /* how far each item's top sits below the horizontal rail's top border, which is shorter with no single word lines */
  .easy-tooltip.rail-tip.rail-row.rail-head,
  .easy-tooltip.rail-tip.rail-row.rail-word {
    --easy-tooltip-distance: 20px;
  }

  .easy-tooltip.rail-tip.rail-row.rail-add {
    --easy-tooltip-distance: 25px;
  }

  .easy-tooltip.rail-tip.rail-row.rail-short.rail-head,
  .easy-tooltip.rail-tip.rail-row.rail-short.rail-word {
    --easy-tooltip-distance: 17px;
  }

  .easy-tooltip.rail-tip.rail-row.rail-short.rail-add {
    --easy-tooltip-distance: 22px;
  }
</style>
