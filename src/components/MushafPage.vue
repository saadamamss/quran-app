<template>
  <div
    class="mushaf-page bg-[#f9f7f0] dark:bg-[#1a1a1a] transition-colors duration-300 relative overflow-hidden"
    :class="[
      {
        'border-r-4 border-black/5': pageNumber % 2 !== 0,
        'border-l-4 border-black/5': pageNumber % 2 === 0,
      },
      { 'tasmee-mode': tasmeeActive },
      { 'tasmee-picking': tasmeeActive && tasmeeStore.pickingStart },
    ]"
    v-if="isActive || isPreloaded"
  >
    <!-- Background Texture Overlay (local CSS pattern: no external requests) -->
    <div class="paper-texture absolute inset-0 opacity-[0.03] pointer-events-none mix-blend-multiply"></div>

    <div v-if="loading" class="h-full flex items-center justify-center">
      <div class="flex flex-col items-center gap-3">
        <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"></div>
        <span class="text-sm font-bold text-emerald-600/60 uppercase tracking-widest">
          رسم الآيات
        </span>
      </div>
    </div>

    <div
      v-else-if="error"
      class="h-full flex flex-col gap-3 items-center justify-center text-red-500 p-10 text-center"
    >
      <p class="font-bold">{{ error }}</p>
      <button
        type="button"
        class="text-sm font-bold text-emerald-600 hover:underline dark:text-emerald-400"
        @click="retryLoad"
      >
        إعادة المحاولة
      </button>
    </div>

    <div v-else class="h-full flex flex-col p-2 md:p-4 relative z-10 overflow-hidden">
      <!-- Page Header -->
      <div
        class="w-full flex justify-between items-center mb-2 md:mb-4 max-w-[410px] m-auto text-gray-500 dark:text-gray-400"
        v-if="pageData"
      >
        <div class="flex flex-col items-start">
          <span class="text-xs font-bold thuluth">{{ juzName }}</span>
        </div>

        <div class="flex gap-4 items-center">
          <div v-for="surah in surahs" :key="surah" class="flex flex-col items-center">
            <span class="surah-header-font text-xl leading-none">
              {{ String(surah).padStart(3, '0') }}
            </span>
          </div>
        </div>
      </div>

      <!-- Main Mushaf Content with Decorative Border -->
      <div class="flex-1 flex flex-col items-center justify-center relative min-h-0 w-full max-w-[410px] m-auto">
        <!-- Decorative Border (Visible on Desktop/Larger screens) -->
        <div
          class="absolute -inset-1 md:-inset-3 border-[6px] md:border-[12px] border-double border-emerald-900/5 dark:border-emerald-100/5 rounded-sm pointer-events-none"
        ></div>

        <div
          class="page-container w-full flex flex-col h-full"
          :class="[
            `page_${pageNumber} p${pageNumber}-v1`,
            [1, 2].includes(pageNumber) ? 'justify-center' : 'justify-between',
          ]"
        >
          <div
            v-for="(line, index) in lines"
            :key="index"
            class="flex line relative group/line"
            :class="[
              `Page${pageNumber}-line${index + 1}`,
              line.center ? 'justify-center' : 'justify-between',
              { 'items-center': true },
            ]"
          >
            <!-- Surah Header in the middle of page -->
            <div class="w-full py-2 my-1 relative" v-if="line.type === 'surah'">
              <div class="absolute inset-0 flex items-center" aria-hidden="true">
                <div class="w-full border-t border-emerald-900/10 dark:border-emerald-100/10"></div>
              </div>
              <div class="relative flex justify-center">
                <span
                  class="bg-[#f9f7f0] dark:bg-[#1a1a1a] px-3 text-3xl surah-header-font text-emerald-900/80 dark:text-emerald-100/80"
                >
                  {{ String(line.chapter).padStart(3, '0') }}
                </span>
              </div>
            </div>

            <!-- Basmalah -->
            <div v-else-if="line.type === 'basmalah'" class="w-full py-1 flex justify-center">
              <Basmalah class="h-8 md:h-10 text-emerald-900/90 dark:text-emerald-100/90" />
            </div>

            <!-- Ayah Words -->
            <template v-else>
              <template v-for="(run, runIndex) in line.runs" :key="runIndex">
                <span
                  v-for="(text, wordIndex) in run[1]"
                  :key="`${run[0]}-${wordIndex}`"
                  :class="[
                    `word verse_${run[0]} transition-all duration-200 cursor-pointer text-emerald-900/90 dark:text-emerald-100/90`,
                    {
                      'bg-emerald-600/20 dark:bg-emerald-400/30 rounded shadow-[0_0_12px_rgba(16,185,129,0.4)] scale-105 z-10':
                        !tasmeeActive && audioStore.currentAyahKey === run[0],
                    },
                    {
                      'bg-amber-500/10 dark:bg-amber-400/20 rounded border-b-2 border-amber-500/50':
                        !tasmeeActive &&
                        quranStore.selectedAyahKey === run[0] &&
                        audioStore.currentAyahKey !== run[0],
                    },
                    {
                      'hover:bg-black/5 dark:hover:bg-white/5':
                        !tasmeeActive &&
                        quranStore.selectedAyahKey !== run[0] &&
                        audioStore.currentAyahKey !== run[0],
                    },
                    tasmeeActive ? wordClass(index, runIndex, wordIndex) : '',
                  ]"
                  :title="tasmeeActive ? wordTitle(index, runIndex, wordIndex) : undefined"
                  @mouseover="wordhovered"
                  @mouseleave="wordunhovered"
                  @click.stop="onWordClick($event, run[0], index, runIndex, wordIndex)"
                >
                  {{ text }}
                </span>
              </template>
            </template>

          </div>
        </div>
      </div>

      <!-- Page Footer: page number (right) and hizb marker (left) -->
      <div class="mt-2 md:mt-4 w-full max-w-[410px] mx-auto flex justify-between items-center">
        <div class="relative flex items-center justify-center">
          <span class="text-sm font-bold text-gray-800 dark:text-gray-200 z-10">
            {{ pageNumber.toLocaleString('ar-Eg') }}
          </span>
        </div>
        <div
          v-if="hizbLine"
          class="flex flex-col items-center justify-center leading-none"
        >
          <span
            class="thuluth text-[7px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
          >
            {{ hizbLabel }}
          </span>
          <span class="text-base font-bold thuluth text-emerald-800 dark:text-emerald-200">
            {{ hizbNumber }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import localPageService from '@/services/localPageService'
import fontService from '@/services/fontService'
import { useQuranStore } from '@/stores/quranStore'
import { useAudioStore } from '@/stores/audioStore'
import { useTasmeeStore } from '@/stores/tasmeeStore'
import { pageVerseOrder } from '@/services/tasmee/aligner'
import Basmalah from './basmalah.vue'
import { JUZ } from '@/utils/JUZ'

const quranStore = useQuranStore()
const audioStore = useAudioStore()
const tasmeeStore = useTasmeeStore()
const props = defineProps({
  pageNumber: {
    type: Number,
    required: true,
    validator: (value) => value >= 1 && value <= 604,
  },
  active: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['loaded'])

const pageData = ref(null)
const loading = ref(false)
const error = ref(null)

// Only load if active or marked as preloaded
const isActive = computed(() => props.active)
const isPreloaded = computed(() => {
  // Preload if the page is within 5 pages of the current page
  return Math.abs(props.pageNumber - quranStore.currentPage) <= 5
})

// Precomputed page layout (see docs/PAGE_DATA_PIPELINE.md).
const lines = computed(() => pageData.value?.lines ?? [])
const surahs = computed(() => pageData.value?.surahs ?? [])
const juzName = computed(() => (pageData.value ? (JUZ[pageData.value.juz]?.name ?? '') : ''))
const hizbLine = computed(() => pageData.value?.hizbLine ?? null)
const hizbLabel = computed(() => pageData.value?.hizbLabel ?? '')
const hizbNumber = computed(() => pageData.value?.hizb ?? '')

// ------------------------------------------------------------------ tasmee
const tasmeeActive = computed(
  () => tasmeeStore.enabled && tasmeeStore.page === props.pageNumber,
)

// Map every displayed glyph span (line:run:word) to the flat reference word
// index / indices it represents. Ayah-number glyphs map to null; the four
// API-merged-glyph verses map one displayed glyph to several ref words (gmap).
const glyphWordMap = computed(() => {
  const page = pageData.value
  if (!page?.tasmee) return null
  const info = new Map()
  let flat = 0
  for (const key of pageVerseOrder(page)) {
    const entry = page.tasmee[key]
    if (!entry) continue
    const gmap = entry.gmap || null
    const totalDisplayed = (gmap ? gmap.length : entry.words.length) + 1
    const prefix = gmap ? [0] : null
    if (gmap) {
      for (let i = 0; i < gmap.length; i++) prefix.push(prefix[i] + gmap[i])
    }
    info.set(key, { start: flat, gmap, prefix, totalDisplayed, offset: 0 })
    flat += entry.words.length
  }
  const map = new Map()
  ;(page.lines || []).forEach((line, lineIndex) => {
    if (line.type !== 'words') return
    line.runs.forEach(([key, glyphs], runIndex) => {
      const verse = info.get(key)
      if (!verse) return
      glyphs.forEach((_, wordIndex) => {
        const ordinal = verse.offset + wordIndex
        const mapKey = `${lineIndex}:${runIndex}:${wordIndex}`
        if (ordinal >= verse.totalDisplayed - 1) {
          map.set(mapKey, null)
        } else if (verse.gmap) {
          const from = verse.start + verse.prefix[ordinal]
          const count = verse.gmap[ordinal]
          const indices = []
          for (let t = 0; t < count; t++) indices.push(from + t)
          map.set(mapKey, indices)
        } else {
          map.set(mapKey, verse.start + ordinal)
        }
      })
      verse.offset += glyphs.length
    })
  })
  return map
})

function mappedFlatIndices(lineIndex, runIndex, wordIndex) {
  const map = glyphWordMap.value
  if (!map) return null
  const mapped = map.get(`${lineIndex}:${runIndex}:${wordIndex}`)
  if (mapped === null || mapped === undefined) return null
  return Array.isArray(mapped) ? mapped : [mapped]
}

function wordVerdict(lineIndex, runIndex, wordIndex) {
  const indices = mappedFlatIndices(lineIndex, runIndex, wordIndex)
  if (!indices) return null
  const offset = tasmeeStore.startWordIndex
  const results = tasmeeStore.results
  let anyActive = false
  let anyErr = false
  let anyMut = false
  let mutMatched = true
  let anyPending = false
  for (const flatIndex of indices) {
    if (flatIndex < offset) continue
    const r = results[flatIndex - offset]
    if (!r) continue
    anyActive = true
    if (r.state === 'pending') anyPending = true
    else if (r.state === 'err') anyErr = true
    else if (r.state === 'mutashabih') {
      anyMut = true
      if (!r.matched) mutMatched = false
    }
  }
  if (!anyActive) return null
  if (anyErr) return { state: 'err' }
  if (anyMut) return { state: 'mutashabih', matched: mutMatched }
  if (anyPending) return { state: 'pending' }
  return { state: 'ok' }
}

function wordClass(lineIndex, runIndex, wordIndex) {
  const indices = mappedFlatIndices(lineIndex, runIndex, wordIndex)
  if (!indices) return ''
  if (tasmeeStore.pickingStart && tasmeeStore.canChooseStart) {
    return indices.includes(tasmeeStore.startWordIndex)
      ? 'tasmee-start-candidate tasmee-start-word'
      : 'tasmee-start-candidate'
  }
  const verdict = wordVerdict(lineIndex, runIndex, wordIndex)
  let cls = ''
  if (verdict) {
    if (verdict.state === 'pending') {
      cls = tasmeeStore.phase === 'review' ? 'tasmee-review-pending' : 'tasmee-masked'
    } else if (verdict.state === 'ok') {
      cls = 'tasmee-ok'
    } else if (verdict.state === 'err') {
      cls = 'tasmee-err'
    } else if (verdict.state === 'mutashabih') {
      cls = verdict.matched ? 'tasmee-mutashabih' : 'tasmee-mutashabih tasmee-mut-miss'
    }
  }
  if (indices.includes(tasmeeStore.startWordIndex)) {
    cls = cls ? `${cls} tasmee-start-word` : 'tasmee-start-word'
  }
  return cls
}

function wordTitle(lineIndex, runIndex, wordIndex) {
  if (tasmeeStore.pickingStart && tasmeeStore.canChooseStart) {
    return mappedFlatIndices(lineIndex, runIndex, wordIndex)
      ? 'اضغط للبدء من هنا'
      : undefined
  }
  const verdict = wordVerdict(lineIndex, runIndex, wordIndex)
  if (!verdict) return undefined
  switch (verdict.state) {
    case 'pending':
      return tasmeeStore.phase === 'review'
        ? 'لم تُقرأ هذه الكلمة'
        : 'كلمة مخفية حتى يتم التسميع'
    case 'ok':
      return 'مطابقة'
    case 'err':
      return 'لم تطابق — راجع مع معلمك'
    case 'mutashabih':
      return verdict.matched
        ? 'موضع متشابه — تحقق منه مع معلمك'
        : 'موضع متشابه لم يطابق — راجع مع معلمك'
    default:
      return undefined
  }
}

// Load page data from the local dataset, and wait for the page font.
// Rendering before the glyph font is ready shows garbage, so both must be
// available before `pageData` is set.
const loadPageData = async () => {
  if (pageData.value) return // Already loaded
  try {
    loading.value = true
    error.value = null

    const [data, fontReady] = await Promise.all([
      localPageService.loadPage(props.pageNumber),
      fontService.ensureFont(props.pageNumber),
    ])

    if (!fontReady) {
      throw new Error('تعذر تحميل خط الصفحة — تحقق من الاتصال')
    }

    pageData.value = data

    // Set first verse key for this page in store
    quranStore.setPageFirstVerseKey(props.pageNumber, data.firstVerse)

    emit('loaded', props.pageNumber)
  } catch (err) {
    error.value = err?.message || 'تعذر تحميل الصفحة'
    console.log(err)
  } finally {
    loading.value = false
  }
}

const retryLoad = () => {
  error.value = null
  fontService.clear(props.pageNumber)
  loadPageData()
}

// Watch active status and load when needed
watch(
  () => props.active,
  (active) => {
    if (active) {
      loadPageData()
    }
  },
  { immediate: true },
)

// Also load if preloaded becomes true
watch(
  isPreloaded,
  (preloaded) => {
    if (!preloaded) return
    // Warm the JSON for pages just off-screen; fonts are handled by
    // MushafSlider (current ±1) so we never download a page we don't show.
    if (Math.abs(props.pageNumber - quranStore.currentPage) <= 2) {
      localPageService.preload(props.pageNumber)
    }
  },
  { immediate: true },
)

// Keep the app header's current surah in sync with the visible page.
watch(
  [() => props.active, () => quranStore.currentPage, surahs],
  () => {
    if (!props.active || !pageData.value) return
    if (quranStore.currentPage !== props.pageNumber) return

    const next = surahs.value
    const current = quranStore.currentSurah
    const same =
      Array.isArray(current) &&
      current.length === next.length &&
      current.every((value, i) => value === next[i])
    if (!same) quranStore.setCurrentSurah(next)
  },
  { immediate: true },
)

const onWordClick = (event, verseKey, lineIndex, runIndex, wordIndex) => {
  if (tasmeeActive.value) {
    if (!tasmeeStore.pickingStart || !tasmeeStore.canChooseStart) return
    const indices = mappedFlatIndices(lineIndex, runIndex, wordIndex)
    if (!indices) return
    tasmeeStore.setStartWord(indices[0])
    return
  }
  quranStore.setSelectedAyahKey(verseKey)
}

const wordhovered = (e) => {
  if (tasmeeActive.value) return
  Array.from(document.getElementsByClassName(e.target.className)).forEach((element) => {
    element.classList.add('hoverd')
  })
}
const wordunhovered = (e) => {
  if (tasmeeActive.value) return
  Array.from(document.getElementsByClassName(e.target.className)).forEach((element) => {
    element.classList.remove('hoverd')
  })
}
</script>

<style scoped>
.paper-texture {
  background-image:
    radial-gradient(rgba(0, 0, 0, 0.55) 0.5px, transparent 0.6px),
    radial-gradient(rgba(0, 0, 0, 0.35) 0.5px, transparent 0.6px);
  background-size: 7px 7px, 11px 11px;
  background-position: 0 0, 3px 5px;
}

.mushaf-page {
  width: 100%;
  height: 100%;
  position: relative;
  font-size: clamp(24px, 3.4vh, 28px);
  user-select: none;
}

.surah-header-font {
  font-family: 'surah-name', sans-serif;
}

.page-container {
  padding: 5px;
}

.word {
  display: inline-block;
  padding: 0 1px;
}

.word.hoverd {
  background-color: rgba(16, 185, 129, 0.05);
  border-radius: 2px;
}

/* ---------------------------------------------------------------- tasmee */
.tasmee-mode .word {
  cursor: default !important;
  -webkit-user-select: none;
  user-select: none;
}

/* Start picker: all words are temporarily visible to tap a starting word. */
.word.tasmee-start-candidate {
  color: #065f46 !important;
  background: rgba(16, 185, 129, 0.07);
  border-radius: 4px;
  cursor: pointer !important;
}
:global(.dark) .word.tasmee-start-candidate {
  color: #a7f3d0 !important;
  background: rgba(52, 211, 153, 0.1);
}
.word.tasmee-start-candidate:hover {
  background: rgba(16, 185, 129, 0.22) !important;
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.55);
}
.word.tasmee-start-word {
  outline: 1px dashed rgba(16, 185, 129, 0.9);
  outline-offset: 2px;
  border-radius: 4px;
}

/* Live: pending word is hidden but keeps its exact layout width. */
.word.tasmee-masked {
  color: transparent !important;
  text-shadow: none !important;
  background: linear-gradient(
      100deg,
      rgba(16, 185, 129, 0.1) 20%,
      rgba(16, 185, 129, 0.24) 40%,
      rgba(16, 185, 129, 0.1) 60%
    )
    !important;
  background-size: 220% 100% !important;
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.12);
  animation: tasmee-shimmer 1.8s ease-in-out infinite;
}
:global(.dark) .word.tasmee-masked {
  background: linear-gradient(
      100deg,
      rgba(52, 211, 153, 0.12) 20%,
      rgba(52, 211, 153, 0.26) 40%,
      rgba(52, 211, 153, 0.12) 60%
    )
    !important;
  background-size: 220% 100% !important;
  box-shadow: inset 0 0 0 1px rgba(52, 211, 153, 0.16);
}

@keyframes tasmee-shimmer {
  0% {
    background-position: 100% 0;
  }
  100% {
    background-position: -100% 0;
  }
}

.word.tasmee-ok {
  color: #047857 !important;
  background: rgba(16, 185, 129, 0.13);
  border-radius: 4px;
}
:global(.dark) .word.tasmee-ok {
  color: #6ee7b7 !important;
  background: rgba(16, 185, 129, 0.2);
}

.word.tasmee-err {
  color: #be123c !important;
  background: rgba(244, 63, 94, 0.13);
  border-radius: 4px;
  box-shadow: inset 0 -2px 0 rgba(244, 63, 94, 0.55);
}
:global(.dark) .word.tasmee-err {
  color: #fda4af !important;
  background: rgba(244, 63, 94, 0.22);
}

.word.tasmee-mutashabih {
  color: #b45309 !important;
  background: rgba(245, 158, 11, 0.16);
  border-radius: 4px;
  box-shadow: inset 0 -2px 0 rgba(245, 158, 11, 0.6);
}
:global(.dark) .word.tasmee-mutashabih {
  color: #fcd34d !important;
  background: rgba(245, 158, 11, 0.2);
}
.word.tasmee-mutashabih.tasmee-mut-miss {
  box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.75);
  border-bottom: 2px dashed rgba(180, 83, 9, 0.75);
}
:global(.dark) .word.tasmee-mutashabih.tasmee-mut-miss {
  border-bottom-color: rgba(252, 211, 77, 0.8);
}

/* Review: words never reached stay revealed but muted. */
.word.tasmee-review-pending {
  color: #9ca3af !important;
  opacity: 0.75;
  background: transparent !important;
}
:global(.dark) .word.tasmee-review-pending {
  color: #6b7280 !important;
}

/* Ensure lines are responsive but maintain layout */
.line {
  width: 100%;
  min-height: 1.5em;
}

@media (max-width: 640px) {
  .mushaf-page {
    font-size: 25.4px;
  }
  .page-container {
    padding: 5px;
  }
}

/* Custom scrollbar for dark mode compatibility */
.custom-scrollbar::-webkit-scrollbar {
  width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(16, 185, 129, 0.2);
  border-radius: 10px;
}
</style>
<!-- Page data is precomputed: see docs/PAGE_DATA_PIPELINE.md -->
