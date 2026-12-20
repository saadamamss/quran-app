<template>
  <div
    class="offline-prep h-screen min-h-screen w-full overflow-y-auto flex items-center justify-center bg-gradient-to-br from-[#f7f3e8] via-[#f1ecdf] to-[#e7dfcd] dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 px-4 py-8 transition-colors"
  >
    <div
      class="w-full max-w-lg rounded-3xl bg-white/90 dark:bg-gray-900/90 border border-emerald-900/10 dark:border-emerald-100/10 shadow-2xl shadow-emerald-900/10 px-6 py-8 sm:px-8 sm:py-10 text-center backdrop-blur"
    >
      <!-- Ornament + title -->
      <div class="flex flex-col items-center gap-3 mb-6">
        <div
          class="flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-600/10 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-300"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="w-8 h-8"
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
        <h1 class="text-3xl sm:text-4xl font-bold text-emerald-900 dark:text-emerald-100 thuluth">
          المصحف الشريف
        </h1>
      </div>

      <!-- Checking stored pack -->
      <div v-if="phase === 'checking'" class="flex flex-col items-center gap-4 py-6">
        <div class="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"></div>
        <p class="text-sm font-bold text-emerald-700/70 dark:text-emerald-300/70">
          جارٍ فتح المصحف…
        </p>
      </div>

      <!-- Start / resume screen -->
      <template v-else-if="phase === 'idle'">
        <template v-if="storageError">
          <h2 class="text-lg font-bold text-gray-800 dark:text-gray-100 mb-2">
            التخزين المحلي غير متاح
          </h2>
          <p class="text-sm leading-7 text-gray-600 dark:text-gray-400 mb-6">
            لا يسمح هذا المتصفح بحفظ بيانات المصحف محليًا (أو أنه في وضع تصفح خاص). يمكنك متابعة
            القراءة الآن؛ سيتم تنزيل خط كل صفحة عند فتحها.
          </p>
          <button
            type="button"
            class="w-full py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-colors"
            @click="finish"
          >
            متابعة القراءة
          </button>
        </template>

        <template v-else>
          <h2 class="text-xl font-bold text-gray-800 dark:text-gray-100 mb-3">
            تجهيز المصحف للاستخدام دون اتصال
          </h2>
          <p class="text-sm leading-7 text-gray-600 dark:text-gray-400 mb-2">
            لتحميل جميع الصفحات <span class="font-bold">604</span> مرة واحدة فقط، ننزّل خطوط الصفحات
            ونصوصها في <span class="font-bold">{{ totalBundles }}</span> حزمة (نحو 46 م.ب). بعد ذلك
            تُفتح كل صفحة من جهازك دون أي طلب شبكة.
          </p>

          <div
            v-if="hasPartial"
            class="mb-5 mt-4 rounded-xl border border-emerald-600/20 bg-emerald-50/70 dark:bg-emerald-400/10 dark:border-emerald-400/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
          >
            تم حفظ {{ donePages }} من {{ totalPages }} صفحة — يمكنك المتابعة من حيث توقفت.
          </div>

          <div class="flex flex-col gap-3 mt-7">
            <button
              type="button"
              class="w-full py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold shadow-lg shadow-emerald-600/20 transition-colors flex items-center justify-center gap-2"
              @click="startDownload"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                stroke-width="2"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"
                />
              </svg>
              {{ hasPartial ? 'متابعة التحميل' : 'تحميل المصحف الآن' }}
            </button>
            <button
              type="button"
              class="w-full py-2.5 px-6 rounded-xl text-sm font-bold text-gray-500 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              @click="finish"
            >
              تخطي والمتابعة الآن
            </button>
          </div>
          <p class="text-xs leading-6 text-gray-400 dark:text-gray-500 mt-4">
            عند التخطي تُنزَّل خطوط الصفحات عند فتحها لأول مرة فقط. ويمكنك تحميل الحزم لاحقًا.
          </p>
        </template>
      </template>

      <!-- Downloading -->
      <template v-else-if="phase === 'downloading'">
        <h2 class="text-xl font-bold text-gray-800 dark:text-gray-100 mb-5">جارٍ تجهيز المصحف…</h2>

        <div class="flex items-baseline justify-center gap-1 mb-3">
          <span class="text-4xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {{ percent }}
          </span>
          <span class="text-lg font-bold text-emerald-700/70 dark:text-emerald-300/70">%</span>
        </div>

        <div
          class="w-full h-3 rounded-full bg-emerald-900/10 dark:bg-emerald-100/10 overflow-hidden mb-4"
          role="progressbar"
          :aria-valuenow="percent"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-label="تقدم تحميل المصحف"
        >
          <div
            class="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-[width] duration-500 ease-out"
            :style="{ width: percent + '%' }"
          ></div>
        </div>

        <div
          class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-gray-600 dark:text-gray-400 mb-2"
        >
          <span>الحزمة {{ displayBundle }} من {{ totalBundles }}</span>
          <span class="text-gray-300 dark:text-gray-600">•</span>
          <span>{{ donePages }} من {{ totalPages }} صفحة</span>
          <span class="text-gray-300 dark:text-gray-600">•</span>
          <span dir="ltr">{{ downloadedMb }} MB</span>
        </div>

        <p class="text-xs leading-6 text-gray-400 dark:text-gray-500 mt-4 mb-6">
          يُحفظ ما تم تنزيله تلقائيًا. إن انقطع الاتصال أو أغلقت الصفحة يمكنك المتابعة من حيث توقفت.
        </p>

        <div class="flex flex-col items-center gap-2">
          <button
            type="button"
            class="w-full py-2.5 px-6 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            @click="pauseDownload"
          >
            إيقاف مؤقت
          </button>
          <button
            type="button"
            class="w-full py-2 px-6 rounded-xl text-sm font-bold text-gray-500 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            @click="finish"
          >
            تخطي والمتابعة الآن
          </button>
        </div>
      </template>

      <!-- Error -->
      <template v-else-if="phase === 'error'">
        <div
          class="mx-auto mb-4 flex items-center justify-center w-12 h-12 rounded-full bg-red-500/10 text-red-600 dark:text-red-400"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="w-6 h-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
        </div>
        <h2 class="text-xl font-bold text-gray-800 dark:text-gray-100 mb-2">تعذر إكمال التحميل</h2>
        <p class="text-sm leading-7 text-red-600 dark:text-red-400 mb-3">{{ errorMessage }}</p>

        <div
          v-if="hasPartial"
          class="mb-5 rounded-xl border border-emerald-600/20 bg-emerald-50/70 dark:bg-emerald-400/10 dark:border-emerald-400/20 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
        >
          تم حفظ {{ donePages }} من {{ totalPages }} صفحة، وستتم المتابعة من حيث توقفت.
        </div>

        <div class="flex flex-col gap-3 mt-4">
          <button
            type="button"
            class="w-full py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-600/20 transition-colors"
            @click="startDownload"
          >
            إعادة المحاولة
          </button>
          <button
            type="button"
            class="w-full py-2.5 px-6 rounded-xl text-sm font-bold text-gray-500 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            @click="finish"
          >
            تخطي والمتابعة الآن
          </button>
        </div>
      </template>

      <!-- Complete -->
      <div v-else-if="phase === 'complete'" class="flex flex-col items-center gap-4 py-4">
        <div
          class="flex items-center justify-center w-16 h-16 rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-600/30"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="w-9 h-9"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 class="text-2xl font-bold text-emerald-800 dark:text-emerald-200">
          تم تجهيز المصحف بنجاح
        </h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">
          جميع الصفحات محفوظة على جهازك — جارٍ فتح المصحف…
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import offlinePack from '@/services/offlinePackService'

const emit = defineEmits(['done'])

const totalPages = offlinePack.TOTAL_PAGES
const totalBundles = offlinePack.BUNDLE_COUNT

// checking → idle → downloading → complete | error (back to idle when paused)
const phase = ref('checking')
const status = ref(null)
const progress = ref(null)
const errorMessage = ref('')
const storageError = ref('')

let controller = null
let completionTimer = null
let finished = false

const donePages = computed(() => progress.value?.donePages ?? status.value?.donePages ?? 0)
const doneBundles = computed(() => progress.value?.doneBundles ?? status.value?.doneBundles ?? 0)
const percent = computed(() => Math.round((donePages.value / totalPages) * 100))
const downloadedMb = computed(() => ((progress.value?.loadedBytes ?? 0) / 1048576).toFixed(1))
const hasPartial = computed(() => donePages.value > 0 && donePages.value < totalPages)
const displayBundle = computed(() =>
  Math.min(doneBundles.value + (donePages.value < totalPages ? 1 : 0), totalBundles),
)

async function refreshStatus() {
  const result = await offlinePack.getStatus()
  status.value = result
  if (result.storageError) {
    storageError.value = result.storageError
  }
  return result
}

function finish() {
  if (finished) return
  finished = true
  if (controller) {
    controller.abort()
    controller = null
  }
  emit('done')
}

function friendlyError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'لا يوجد اتصال بالإنترنت. اتصل ثم أعد المحاولة، أو تخطَّ التحميل.'
  }
  const msg = err?.message || ''
  if (msg.startsWith('تعذر') || msg.startsWith('اكتمل')) return msg
  return 'تعذر إكمال التحميل — تحقق من الاتصال وحاول مجددًا.'
}

async function startDownload() {
  if (phase.value === 'downloading') return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    errorMessage.value = friendlyError(null)
    phase.value = 'error'
    return
  }

  errorMessage.value = ''
  controller = new AbortController()
  phase.value = 'downloading'

  try {
    const final = await offlinePack.downloadPack({
      signal: controller.signal,
      onProgress: (p) => {
        progress.value = p
      },
    })
    if (finished) return
    progress.value = final
    phase.value = 'complete'
    completionTimer = setTimeout(finish, 900)
  } catch (err) {
    if (finished) return
    if (err?.name === 'AbortError') {
      progress.value = null
      await refreshStatus()
      phase.value = 'idle'
    } else {
      await refreshStatus()
      errorMessage.value = friendlyError(err)
      phase.value = 'error'
    }
  } finally {
    controller = null
  }
}

function pauseDownload() {
  if (controller) controller.abort()
}

onMounted(async () => {
  const result = await refreshStatus()
  if (finished) return
  if (result.ready) {
    finish()
    return
  }
  phase.value = 'idle'
})

onUnmounted(() => {
  clearTimeout(completionTimer)
  if (controller) {
    controller.abort()
    controller = null
  }
})
</script>

<style scoped>
.offline-prep {
  font-family: 'Segoe UI', Tahoma, 'Noto Sans Arabic', 'Traditional Arabic', system-ui, sans-serif;
}
</style>
