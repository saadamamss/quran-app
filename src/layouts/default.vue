<template>
  <div
    class="relative flex h-screen min-h-screen max-h-screen bg-white dark:bg-gray-950 transition-colors overflow-hidden"
  >
    <!-- Icon Bar (floating top header, hidden by default) -->
    <nav
      v-if="showRail"
      class="absolute top-0 inset-x-0 h-16 flex flex-row items-center px-3 gap-1.5 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 z-40"
      aria-label="شريط الأدوات"
    >
      <div
        class="flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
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

      <div class="ms-auto flex items-center gap-1">
        <button
          type="button"
          class="flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-emerald-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-emerald-300"
          :class="{
            'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300':
              tasmeeStore.enabled,
          }"
          :aria-pressed="tasmeeStore.enabled"
          :title="tasmeeStore.enabled ? 'إيقاف وضع التسميع' : 'وضع التسميع'"
          aria-label="وضع التسميع"
          @click="tasmeeStore.toggle()"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
            />
          </svg>
          <span class="hidden text-xs font-bold sm:inline">تسميع</span>
        </button>
        <ThemeToggle />
      </div>
    </nav>

    <!-- Mobile Overlay -->
    <div
      v-if="showSidebar"
      @click="showSidebar = false"
      class="md:hidden absolute inset-0 bg-black/50 backdrop-blur-sm z-20"
    ></div>

    <!-- Side Navigation (floating overlay, opened from the icon rail) -->
    <aside
      v-if="showSidebar"
      class="absolute top-16 bottom-0 right-0 w-72 sm:w-80 max-w-[calc(100vw-4rem)] bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 flex flex-col z-30 shadow-xl"
    >
      <template v-if="!tasmeeStore.enabled">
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
      </template>

      <div
        v-else
        class="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center"
      >
        <div
          class="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
            />
          </svg>
        </div>
        <p class="text-sm font-bold text-gray-800 dark:text-gray-100">وضع التسميع نشط</p>
        <p class="text-xs leading-6 text-gray-500 dark:text-gray-400">
          الصفحة مثبّتة على جلسة التسميع الحالية. أنهِ التسميع أو أغلق الوضع من شريط التحكم
          السفلي للتنقل والبحث.
        </p>
      </div>
    </aside>

    <!-- Main Content (click toggles the icon rail) -->
    <main
      class="flex-1 min-w-0 overflow-hidden bg-gray-50 dark:bg-gray-950 flex items-center justify-center transition-all duration-300"
      @click="showRail = !showRail"
    >
      <div
        class="w-full h-full max-w-full mx-auto bg-white dark:bg-gray-900 overflow-hidden relative"
      >
        <MushafSlider />
      </div>
    </main>
  </div>
</template>
<script setup>
import { ref, watch } from 'vue'
import SurahList from '@/components/SurahList.vue'
import JuzList from '@/components/JuzList.vue'
import BookmarksList from '@/components/BookmarksList.vue'
import SearchBar from '@/components/SearchBar.vue'
import MushafSlider from '@/components/MushafSlider.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { useAudioStore } from '@/stores/audioStore'
import { useTasmeeStore } from '@/stores/tasmeeStore'

const tabs = [
  { key: 'surahs', label: 'السور' },
  { key: 'juz', label: 'الأجزاء' },
  { key: 'bookmarks', label: 'العلامات' },
]

const activeTab = ref('surahs')
const showSidebar = ref(false)
const showRail = ref(false)
const audioStore = useAudioStore()
const tasmeeStore = useTasmeeStore()

// The top bar controls the side panel: closing it closes the panel.
watch(showRail, (open) => {
  if (!open) showSidebar.value = false
})

// Entering tasmee closes any open sidebar panel.
watch(
  () => tasmeeStore.enabled,
  (enabled) => {
    if (enabled) showSidebar.value = false
  },
)

const selectSurah = async (surahNumber) => {
  showSidebar.value = false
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
