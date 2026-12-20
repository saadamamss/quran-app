<template>
  <div
    class="relative flex h-screen min-h-screen max-h-screen bg-white dark:bg-gray-950 transition-colors overflow-hidden"
  >
    <!-- Icon Rail (always visible, right edge in RTL) -->
    <nav
      class="w-16 h-full shrink-0 flex flex-col items-center py-3 gap-1.5 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 z-40"
      aria-label="شريط الأدوات"
    >
      <div
        class="mb-2 flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
        aria-hidden="true"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.6"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
          />
        </svg>
      </div>

      <button
        type="button"
        class="flex items-center justify-center w-11 h-11 rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
        :aria-expanded="showSidebar"
        aria-label="إظهار أو إخفاء القائمة"
        :title="showSidebar ? 'إخفاء القائمة' : 'إظهار القائمة'"
        @click="showSidebar = !showSidebar"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="2"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      <div class="w-8 h-px bg-gray-200 dark:bg-gray-800 my-1"></div>

      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        :class="railButtonClass(activeTab === tab.key)"
        :title="tab.label"
        :aria-label="tab.label"
        :aria-pressed="activeTab === tab.key"
        @click="openTab(tab.key)"
      >
        <svg
          v-if="tab.key === 'surahs'"
          xmlns="http://www.w3.org/2000/svg"
          class="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
          />
        </svg>
        <svg
          v-else-if="tab.key === 'juz'"
          xmlns="http://www.w3.org/2000/svg"
          class="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
          />
        </svg>
        <svg
          v-else
          xmlns="http://www.w3.org/2000/svg"
          class="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
          />
        </svg>
      </button>

      <div class="mt-auto pt-2">
        <ThemeToggle />
      </div>
    </nav>

    <!-- Mobile Overlay -->
    <div
      v-if="showSidebar"
      @click="showSidebar = false"
      class="md:hidden absolute inset-0 bg-black/50 backdrop-blur-sm z-20"
    ></div>

    <!-- Side Navigation -->
    <aside
      v-if="showSidebar"
      class="absolute md:relative inset-y-0 right-16 md:right-auto w-72 sm:w-80 max-w-[calc(100vw-4rem)] h-full bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 flex flex-col z-30 shadow-xl md:shadow-none"
    >
      <div class="p-4 border-b border-gray-100 dark:border-gray-800">
        <SearchBar />
      </div>

      <div class="flex p-2 gap-1 border-b border-gray-100 dark:border-gray-800">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          @click="activeTab = tab.key"
          class="flex-1 py-2 text-xs font-bold uppercase tracking-widest rounded-md transition-all"
          :class="[
            activeTab === tab.key
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20'
              : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800',
          ]"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="flex-1 overflow-y-auto custom-scrollbar">
        <SurahList v-if="activeTab === 'surahs'" @select-surah="selectSurah" />
        <JuzList v-if="activeTab === 'juz'" @select-juz="selectSurah" />
        <BookmarksList v-if="activeTab === 'bookmarks'" @select-surah="selectSurah" />
      </div>
    </aside>

    <!-- Main Content -->
    <main
      class="flex-1 min-w-0 overflow-hidden bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-0 md:p-2 lg:p-4 transition-all duration-300"
      :class="{ 'pb-24 md:pb-28': audioStore.currentAyahKey || audioStore.isPlaying }"
    >
      <div
        class="w-full h-full max-w-full mx-auto bg-white dark:bg-gray-900 shadow-2xl rounded-xl overflow-hidden relative"
      >
        <MushafSlider />
      </div>
    </main>
  </div>
</template>
<script setup>
import { ref } from 'vue'
import SurahList from '@/components/SurahList.vue'
import JuzList from '@/components/JuzList.vue'
import BookmarksList from '@/components/BookmarksList.vue'
import SearchBar from '@/components/SearchBar.vue'
import MushafSlider from '@/components/MushafSlider.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { useAudioStore } from '@/stores/audioStore'

const tabs = [
  { key: 'surahs', label: 'السور' },
  { key: 'juz', label: 'الأجزاء' },
  { key: 'bookmarks', label: 'العلامات' },
]

const activeTab = ref('surahs')
const showSidebar = ref(window.innerWidth >= 768)
const audioStore = useAudioStore()

const railButtonClass = (active = false) =>
  active
    ? 'flex items-center justify-center w-11 h-11 rounded-xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 transition-colors'
    : 'flex items-center justify-center w-11 h-11 rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors'

const openTab = (tab) => {
  activeTab.value = tab
  showSidebar.value = true
}

const selectSurah = async (surahNumber) => {
  if (window.innerWidth < 768) showSidebar.value = false
}
</script>

<style>
.custom-scrollbar::-webkit-scrollbar {
  width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: #10b981;
  border-radius: 10px;
}
</style>
<!-- Layout: slim icon rail + collapsible navigation sidebar + full-height Mushaf -->
