<template>
  <Swiper
    :modules="modules"
    :direction="'horizontal'"
    :rtl="true"
    :slides-per-view="slidesPerView"
    :slides-per-group="slidesPerGroup"
    :space-between="spaceBetween"
    :mousewheel="false"
    :keyboard="!tasmeeStore.enabled"
    :allow-touch-move="!tasmeeStore.enabled"
    :initial-slide="initialSlide"
    :virtual="virtualOptions"
    @swiper="onSwiperInit"
    @slide-change="onSlideChange"
    class="mushaf-swiper bg-[#e5e1d3] dark:bg-[#0f0f0f] transition-colors duration-500"
    ref="swiperEl"
  >
    <swiper-slide v-for="(page, index) in 604" :key="index">
      <!-- <div class="mushaf-page bg-yellow-100 h-full">
        {{ page }}
      </div> -->
      <MushafPage :page-number="page" :active="isActive(page)" />
    </swiper-slide>
  </Swiper>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Virtual, Mousewheel, Keyboard } from 'swiper/modules'
import 'swiper/css'
import MushafPage from '@/components/MushafPage.vue'
import localPageService from '@/services/localPageService'
import fontService from '@/services/fontService'
import { useQuranStore } from '@/stores/quranStore'
import { useTasmeeStore } from '@/stores/tasmeeStore'
const modules = [Virtual, Mousewheel, Keyboard]
const TOTAL_PAGES = 604
const store = useQuranStore()
const tasmeeStore = useTasmeeStore()
// Swiper instance reference
const swiperEl = ref(null)
const swiper = ref(null)
const currentPage = computed(() => store.currentPage)
const initialSlide = computed(() => {
  // Use persistent currentPage to set initial slide
  // We need to ensure it's a number
  const page = Number(store.currentPage) || 1
  return page - 1
})
// Single-page reader at every viewport size
const slidesPerView = 1
const slidesPerGroup = 1
const spaceBetween = 0

onUnmounted(() => {
  clearTimeout(fontPreloadTimer)
})

// Virtual slides configuration
const virtualOptions = ref({
  slides: Array.from({ length: TOTAL_PAGES }, (_, i) => i),
  renderExternal: true,
  cache: true, // Enable caching for better performance
})

// All slides (virtual)
const virtualSlides = computed(() => Array.from({ length: TOTAL_PAGES }, (_, i) => i))

// Check if a slide should be rendered/preloaded (font loaded).
// The visible page plus its immediate neighbours are kept active so the next
// swipe is ready; every active page loads its own ~78 KB glyph font.
// Neighbouring JSON is preloaded separately by preloadAround().
const isActive = (pageNumber) => {
  return [currentPage.value - 1, currentPage.value, currentPage.value + 1].includes(pageNumber)
}

// Warm the local page cache around the visible page (best-effort).
// JSON is tiny (~1.6 KB), so we warm ±2 immediately. Fonts are ~78 KB each, so
// we only warm the pages the reader is most likely to turn to (±1), and only
// once the swiper has settled (init/slide events can fire several times).
let fontPreloadTimer = null
const preloadAround = (page) => {
  const p = Number(page) || 1
  localPageService.preload([p - 2, p - 1, p, p + 1, p + 2])

  clearTimeout(fontPreloadTimer)
  fontPreloadTimer = setTimeout(() => {
    const settled = Number(store.currentPage) || p
    fontService.preload([settled - 1, settled + 1])
  }, 600)
}

// Initialize swiper
const onSwiperInit = (swiperInstance) => {
  swiper.value = swiperInstance
  store.setSwiper(swiperInstance)
  preloadAround(store.currentPage)
}

// Handle page change
const onSlideChange = () => {
  if (swiper.value) {
    // Tasmee locks the reader to the session page (words/refs belong to it).
    if (tasmeeStore.enabled) {
      if (swiper.value.activeIndex !== currentPage.value - 1) {
        swiper.value.slideTo(currentPage.value - 1, 0)
      }
      return
    }
    store.setCurrentPage(swiper.value.activeIndex + 1)
    preloadAround(currentPage.value)
  }
}

// Navigation methods
const slidePrev = () => {
  if (swiperEl.value && currentPage.value > 1) {
    swiperEl.value.$el.swiper.slidePrev()
  }
}

const slideNext = () => {
  if (swiperEl.value && currentPage.value < TOTAL_PAGES) {
    swiperEl.value.$el.swiper.slideNext()
  }
}

const goToPage = (page) => {
  page = Math.max(1, Math.min(TOTAL_PAGES, page))
  if (swiperEl.value && page !== currentPage.value) {
    swiperEl.value.$el.swiper.slideTo(page - 1)
  }
}
</script>

<style scoped>
.mushaf-swiper {
  width: 100%;
  height: 100%;
  max-width: 530px;
}

.slide-placeholder {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #f5f2e9;
  color: #666;
  font-size: 1.2rem;
}
</style>
