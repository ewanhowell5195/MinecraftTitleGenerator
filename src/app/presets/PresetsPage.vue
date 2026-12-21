<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from "vue"
  import { account, accountChanges, refreshAccount, signInProviders } from "#lib/state/account.js"
  import { cachedCommunityPreset, managedPresets, ownPresets, refreshUsage } from "#lib/state/community.js"
  import { isPlainClick, useWindowEvents } from "#c/composables/events.js"
  import { notice, showNotice } from "#lib/state/notices.js"
  import { addPreset, deleteSharedPreset, presetsError, presetsLoading } from "#lib/presets/savedPresets.js"
  import { loadPreset } from "#lib/state/presets.js"
  import { askConfirm, confirming } from "#lib/state/confirm.js"
  import { scene } from "#lib/state/scene.js"
  import { closePresetsPage, leavePresetsForEditor, presetsPage, setPresetSearch, setPresetSort, showPresetFilters, showPreset, takeLanding } from "#lib/state/presetsPage.js"
  import { rememberTab, startingTab, usePresetAddress } from "./presetAddress.js"
  import AuthorLink from "./AuthorLink.vue"
  import Badge from "#c/Badge.vue"
  import Button from "#c/Button.vue"
  import Notice from "#c/Notice.vue"
  import DeletePresetDialog from "./DeletePresetDialog.vue"
  import Dropdown from "#c/Dropdown.vue"
  import GoldStar from "./GoldStar.vue"
  import Icon from "#c/Icon.vue"
  import PresetDetail from "./PresetDetail.vue"
  import PresetTile from "./PresetTile.vue"
  import Segments from "#c/Segments.vue"
  import SharePresetDialog from "./SharePresetDialog.vue"
  import TileVote from "./TileVote.vue"
  import UserName from "#c/UserName.vue"
  import ShareUsage from "./ShareUsage.vue"
  import TopBar from "#src/site/TopBar.vue"
  import { useCommunityBrowser } from "#lib/presets/communityBrowser.js"
  import { MINE_FILTERS, MINE_SORTS, useMyPresets } from "#lib/presets/myPresets.js"
  import { SORTS, ratingText, toGoText } from "#lib/presets/presetText.js"
  import { router } from "#src/router.js"

  const TABS = [{ value: "community", label: "Community" }, { value: "mine", label: "My presets" }]
  const EDITOR_TITLE = "Minecraft Title Generator"

  const landed = takeLanding()
  const tab = ref(startingTab(landed))
  const sort = computed({ get: () => presetsPage.sort, set: setPresetSort })
  const mineSearch = ref("")
  const search = computed({ get: () => tab.value === "community" ? presetsPage.search : mineSearch.value, set: value => tab.value === "community" ? setPresetSearch(value) : mineSearch.value = value })
  const { results, loading, error, sentinel, load, selected: selectedCommunity, emptyMessage: communityMessage, clear, pick, pickRandom, searched, searchUser, counted, vote, rename: renameCommunity, forget } = useCommunityBrowser({ sort, search, active: () => tab.value === "community", start: tab.value === "community" && presetsPage.id !== null ? cachedCommunityPreset(presetsPage.id) : null, shown: showCommunity })
  const root = ref(null)
  const { sort: mineSort, filter: mineFilter, selectedCode: selectedLocalCode, stats, removing, shown: localShown, emptyNote, selected: selectedLocal, isSaved, rename: renameLocal, remove, removeShared } = useMyPresets({ search, active: () => tab.value === "mine", forgotten })
  const sharing = ref(null)

  const selected = computed(() => tab.value === "mine" ? selectedLocal.value : selectedCommunity.value)
  const emptyMessage = computed(() => {
    if (tab.value === "community") return communityMessage.value
    return emptyNote.value ?? "You have no presets yet. Use File > Save preset to save the current title here."
  })
  const { followAddress, followOwnShared } = usePresetAddress({ tab, results, error, selectedCommunity, selectedLocalCode, selectedLocal, clearSelection })

  function isMine(preset) {
    return ownPresets.value.includes(preset.id)
  }

  function showCommunity(id) {
    if (id !== null || presetsPage.id !== null || presetsPage.code !== null) showPreset(id)
  }

  function followed(event) {
    if (!isPlainClick(event)) event.stopPropagation()
    else event.preventDefault()
  }

  function clearSelection() {
    selectedLocalCode.value = null
    clear()
  }

  function selectLocal(preset) {
    if (selectedLocalCode.value === preset.code) return clearSelection()
    selectedLocalCode.value = preset.code
  }

  async function filterByUser(name, provider) {
    const toggling = tab.value === "community"
    tab.value = "community"
    await nextTick()
    searchUser(name, provider, toggling)
  }

  function forgotten(id) {
    forget(id)
    if (tab.value === "community") clearSelection()
  }

  async function open(preset) {
    const community = tab.value === "community"
    if (!await loadPreset(preset, community ? preset.id : preset.shared)) return
    if (community) {
      counted(preset)
      scene.preset = { id: preset.id, name: preset.name }
    }
    leavePresetsForEditor()
  }

  function save(preset) {
    addPreset(preset.name, preset.code)
    counted(preset)
  }

  async function removeCommunity(preset) {
    if (managedPresets.value.includes(preset.id)) {
      removing.value = { name: preset.name, shared: preset.id }
      return
    }
    if (!await askConfirm({ title: "Remove preset", message: `Remove ${preset.name} from Community? It's taken off whoever shared it, and the same title can't be shared again.`, action: "Remove", danger: true })) return
    try {
      await deleteSharedPreset(preset.id)
      forgotten(preset.id)
    } catch (err) {
      showNotice(err.message)
    }
  }

  function viewInCommunity(id) {
    selectedLocalCode.value = null
    tab.value = "community"
    showPreset(id)
  }

  function shared(preset) {
    sharing.value = null
    selectedLocalCode.value = null
    tab.value = "community"
    sort.value = "new"
    pick({ ...preset, vote: 0, own: true })
  }

  function key(event) {
    if (event.key !== "Escape" || event.defaultPrevented || sharing.value || removing.value || confirming.value) return
    if (selected.value) clearSelection()
    else if (presetsPage.fromEditor) closePresetsPage()
  }

  useWindowEvents(() => true, { keydown: key })

  watch(tab, value => {
    rememberTab(value)
    mineSearch.value = ""
    showPresetFilters(value === "community")
    selectedLocalCode.value = null
    if (value === "community") {
      load(0)
      if (presetsPage.code !== null) showPreset(null)
      else if (presetsPage.id !== null && !selectedCommunity.value) followAddress()
    } else {
      selectedCommunity.value = null
      if (presetsPage.id !== null) showPreset(null)
    }
  })
  watch(accountChanges, () => {
    if (tab.value === "community") load(0)
  })
  onMounted(() => watchEffect(() => {
    const name = tab.value === "community" ? selectedCommunity.value?.name : null
    document.title = `${name ?? "Presets"} | ${EDITOR_TITLE}`
  }))
  watch(selected, async () => {
    await nextTick()
    root.value?.querySelector(".card.selected")?.scrollIntoView({ block: "nearest" })
  })

  onMounted(() => {
    refreshUsage()
    refreshAccount()
    showPresetFilters(tab.value === "community")
    if (tab.value === "community") load(0)
    rememberTab(tab.value)
    if (landed && tab.value === "mine" && presetsPage.id !== null) followOwnShared(presetsPage.id)
    else followAddress()
  })

  onBeforeUnmount(() => {
    if (router.currentRoute.value.meta.name === "app") document.title = EDITOR_TITLE
  })
</script>

<template>
  <div ref="root" class="page">
    <TopBar class="top" title="Presets">
      <template v-if="presetsPage.fromEditor" #start><Button class="back" @click="closePresetsPage()"><template #icon><Icon name="back" :size="18" /></template><span>Back to editor</span></Button></template>
      <ShareUsage v-if="tab === 'mine'" class="usage divided" />
      <template #end><Segments class="tabs" :options="TABS" v-model="tab" /></template>
    </TopBar>
    <div class="body" :class="{ open: selected }">
      <main class="browse">
        <div class="tools input-row">
          <input class="search" type="text" v-model="search" :placeholder="tab === 'community' ? 'Search names, text or user:name' : 'Search your presets'" aria-label="Search presets" spellcheck="false">
          <template v-if="tab === 'community'">
            <Dropdown class="sort" :options="SORTS" v-model="sort" />
            <Button class="random" @click="pickRandom"><template #icon><Icon name="dice" :size="16" /></template><span>Random</span></Button>
          </template>
          <template v-else>
            <Dropdown class="sort" :options="MINE_FILTERS" v-model="mineFilter" />
            <Dropdown class="sort" :options="MINE_SORTS" v-model="mineSort" />
          </template>
        </div>
        <div class="list">
          <Notice v-if="error" class="spaced">{{ error }}</Notice>
          <Notice v-else-if="tab === 'mine' && presetsError" class="spaced">{{ presetsError }}</Notice>
          <p v-else-if="tab === 'mine' && presetsLoading" class="message empty-state">Loading your presets</p>
          <p v-else-if="tab === 'community' ? !results.length && !loading : !localShown.length" class="message empty-state">{{ emptyMessage }}</p>
          <p v-if="tab === 'mine' && !account && signInProviders.length" class="message empty-state">Sign in to keep your presets under your account. The presets saved in this browser, and anything shared from it, move to your account when you do.</p>
          <div v-if="tab === 'community'" class="grid">
            <PresetTile v-for="preset of results" :key="preset.id" :code="preset.code" :fingerprint="preset.fingerprint" :name="preset.name" :selected="selected?.id === preset.id" @pick="pick(preset)">
              <div class="info">
                <a class="name big ellipsis" :href="`/app/presets/${preset.id}`" @click="followed">{{ preset.name }}</a>
                <Badge v-if="isMine(preset) && !preset.author" tone="accent">Shared by you</Badge>
                <AuthorLink v-else-if="preset.author" class="author" :class="{ yours: isMine(preset) }" :name="preset.author" :provider="preset.authorProvider" :size="13" :searched="searched(preset)" @click.stop="filterByUser(preset.author, preset.authorProvider)" />
                <UserName v-else class="author" community :size="13" />
              </div>
              <span v-if="preset.rating !== null" class="stats rated">
                <span v-tooltip="`From ${preset.votes} votes`"><GoldStar :size="18" />{{ ratingText(preset.rating) }}</span>
              </span>
              <span v-else class="stats needs" v-tooltip="toGoText(preset.votes)">Needs votes</span>
              <TileVote v-if="!isMine(preset)" :mine="preset.vote" @vote="vote(preset, $event)" />
            </PresetTile>
          </div>
          <template v-else>
            <div class="grid">
              <PresetTile v-for="preset of localShown" :key="preset.code" :code="preset.code" :name="preset.name" :selected="selectedLocalCode === preset.code" @pick="selectLocal(preset)">
                <strong class="ellipsis">{{ preset.name }}</strong>
                <Badge v-if="preset.inBrowser" v-tooltip="'Your account is full, so this is only saved in this browser'">This browser only</Badge>
                <span v-if="stats[preset.shared]" class="stats">
                  <span v-tooltip="'Uses'"><Icon name="download" :size="13" />{{ stats[preset.shared].downloads }}</span>
                  <span v-if="stats[preset.shared].rating !== null"><GoldStar :size="13" />{{ stats[preset.shared].rating.toFixed(1) }}</span>
                </span>
              </PresetTile>
            </div>
          </template>
          <p v-if="tab === 'community' && loading" class="message loading empty-state">Loading presets</p>
          <div ref="sentinel" class="sentinel"></div>
        </div>
      </main>
      <PresetDetail v-if="selected && tab === 'community'" class="side" :preset="selected" :searched="searched(selected)" :mine="isMine(selected)" :owned="managedPresets.includes(selected.id)" :admin="!!account?.admin" :saved="isSaved(selected)" @close="clearSelection" @user="filterByUser" @open="open(selected)" @save="save(selected)" @vote="vote(selected, $event)" @rename="renameCommunity(selected, $event)" @remove="removeCommunity(selected)" />
      <PresetDetail v-else-if="selected" class="side" :preset="selected" :stats="stats[selected.shared]" local @close="clearSelection" @user="filterByUser" @open="open(selected)" @rename="renameLocal(selected, $event)" @remove="remove(selected)" @share="sharing = selected" @view="viewInCommunity(selected.shared)" />
    </div>
    <SharePresetDialog v-if="sharing" :preset="sharing" @close="sharing = null" @shared="shared" />
    <DeletePresetDialog v-if="removing" :preset="removing" :can-delete-shared="managedPresets.includes(removing.shared)" @close="removing = null" @delete="removeShared" />
    <p v-if="notice" class="toast" role="status">{{ notice }}</p>
  </div>
</template>

<style scoped>
  .page {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    background: var(--bg);
  }

  .top {
    flex: none;
  }

  .back {
    flex: none;
  }

  .tabs {
    width: 280px;
  }

  .body {
    flex: 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }

  .body.open {
    grid-template-columns: minmax(0, 1fr) min(50%, 1024px);
  }

  .browse {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .tools {
    flex: none;
    padding: 16px 20px;
  }

  .sort {
    flex: none;
    width: 200px;
  }

  .sort :deep(.trigger) {
    height: 100%;
  }

  .random {
    flex: none;
  }

  .usage {
    flex: none;
    padding-left: var(--bar-item-padding);
  }

  .list {
    flex: 1;
    min-height: 0;
    padding: 0 20px 24px;
    overflow-y: auto;
    container-type: inline-size;
  }

  .message {
    margin: 0 0 12px;
  }

  .spaced {
    margin-bottom: 12px;
  }

  .message.loading {
    margin: 12px 0 0;
  }

  .grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(320px, 30cqi, 420px)), 1fr));
    gap: 12px;
  }

  .name {
    flex: 1;
    font-weight: 700;
    color: inherit;
    text-decoration: none;
  }

  .stats {
    display: flex;
    flex: none;
    gap: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .stats span {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .rated {
    font-size: var(--font-lg);
    font-weight: 700;
    color: var(--text);
  }

  .needs {
    color: var(--faint);
  }

  .info {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
    min-height: calc((var(--font-base) + var(--font-sm)) * 1.4 + 2px);
  }

  .name.big {
    max-width: 100%;
    font-size: var(--font-base);
  }

  .author {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    color: var(--muted);
  }

  button.author:hover {
    color: var(--text);
  }

  .author.yours {
    color: var(--accent);
  }

  .sentinel {
    height: 1px;
  }

  .toast {
    top: 68px;
  }

  @media (max-width: 1420px) {
    .body.open {
      grid-template-columns: 720px minmax(0, 1fr);
    }
  }

  @media (max-width: 1200px) {
    .body.open {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
  }

  @media (max-width: 1100px) {
    .tools {
      flex-wrap: wrap;
    }

    .tools .search {
      flex-basis: 100%;
    }

    .sort {
      flex: 1;
      width: auto;
    }
  }

  @media (max-width: 800px) {
    .top {
      flex-wrap: wrap;
      row-gap: 8px;
      padding-top: 8px;
      padding-bottom: 8px;
    }

    .usage {
      order: 1;
      flex-basis: 100%;
      margin-left: 0;
      padding-left: 0;
    }

    .usage::before,
    .back span {
      display: none;
    }

    .tabs {
      flex: 1;
      width: auto;
    }

    .tools {
      padding: 12px 12px 0;
    }

    .list {
      padding: 12px 12px 20px;
    }

    .body.open {
      grid-template-columns: minmax(0, 1fr);
    }

    .side {
      position: absolute;
      inset: 0;
      z-index: 3;
    }
  }
</style>
