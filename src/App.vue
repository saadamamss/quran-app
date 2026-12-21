<template>
  <template v-if="appReady">
    <router-view />
    <AyahModal />
    <AudioPlayer v-if="!tasmeeStore.enabled" />
    <TasmeeDock />
  </template>
  <OfflinePrep v-else @done="appReady = true" />
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { RouterView } from 'vue-router'
import OfflinePrep from '@/components/OfflinePrep.vue'
import AyahModal from '@/components/AyahModal.vue'
import AudioPlayer from '@/components/AudioPlayer.vue'
import TasmeeDock from '@/components/TasmeeDock.vue'
import { useQuranStore } from '@/stores/quranStore'
import { useTasmeeStore } from '@/stores/tasmeeStore'

const store = useQuranStore()
const tasmeeStore = useTasmeeStore()
const appReady = ref(false)

onMounted(() => {
  // Apply persisted theme on startup
  if (store.settings.theme === 'dark') {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
})
</script>

<style>
/* Add your styles here */
.app {
  direction: rtl;
  font-family: 'Traditional Arabic', 'Amiri', serif;
}
.arabic {
  font-size: 1.5rem;
  line-height: 2.5rem;
}

@media (max-width: 768px) {
  .main-content {
    flex-direction: column;
  }

  .side-nav {
    width: 100%;
    height: 300px;
    border-right: none;
    border-bottom: 1px solid #dee2e6;
  }

  .tabs {
    position: sticky;
    top: 0;
    background-color: #f8f9fa;
    z-index: 1;
  }
}
</style>
