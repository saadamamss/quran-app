<template>
  <div
    v-if="store.enabled"
    class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-2 sm:p-3"
    dir="rtl"
  >
    <!-- About / disclaimer / model credit -->
    <Transition name="tasmee-fade">
      <div
        v-if="showInfo"
        class="pointer-events-auto w-full max-w-xl rounded-2xl border border-emerald-900/10 bg-white/95 p-4 text-right text-xs leading-6 text-gray-600 shadow-2xl backdrop-blur dark:border-emerald-100/10 dark:bg-gray-900/95 dark:text-gray-300"
      >
        <div class="mb-2 flex items-center justify-between gap-2">
          <h3 class="text-sm font-bold text-emerald-800 dark:text-emerald-200">
            حول التسميع ومصدر النموذج
          </h3>
          <button
            type="button"
            class="rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
            aria-label="إغلاق المعلومات"
            title="إغلاق"
            @click="showInfo = false"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
            >
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <p class="mb-1.5">
          يعمل التسميع <span class="font-bold">محليًا داخل متصفحك</span>: لا يُرسل صوتك إلى أي
          خادم، ويعمل دون اتصال بعد توفّر ملفات التطبيق والنموذج.
        </p>
        <p class="mb-1.5">
          المحرك الصوتي: نموذج
          <span dir="ltr" class="font-mono text-[11px]">quran-phoneme-zipformer</span>
          من
          <span class="font-bold">Quran-Lab</span> (المؤلف
          <span class="font-bold">Muno459</span>)، ونسخة
          <span dir="ltr" class="font-mono text-[11px]">swaraadam/quran-phoneme-zipformer</span>،
          مرخّص بموجب
          <span dir="ltr" class="font-mono text-[11px]">Quran-Lab No-Profit License</span>
          للاستخدام الحر غير التجاري. جميع الحقوق لمؤلفي النموذج، وملف الترخيص مرفق مع النموذج.
        </p>
        <p class="mb-1.5">
          التطبيق مجاني بالكامل، بلا إعلانات ولا اشتراكات ولا مدفوعات. ويُشترط للاستخدام وفق
          الترخيص ألا يكون التطبيق أو الخدمة مولِّدة لأي ربح.
        </p>
        <p
          class="rounded-xl border border-amber-500/25 bg-amber-50/80 px-3 py-2 text-[11px] leading-5 text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200"
        >
          <span class="font-bold">تنبيه مهم:</span> التسميع أداة تعليمية تقديرية لمساعدة الحفظ، وقد
          تخطئ في المدود والتجويد والمواضع المتشابهة. لا تُعدّ حكمًا نهائيًا على التلاوة ولا تغني
          عن العرض والتسميع على معلم.
        </p>
      </div>
    </Transition>

    <!-- Control bar -->
    <div
      class="pointer-events-auto w-full max-w-xl rounded-2xl border border-gray-200/80 bg-white/95 px-3 py-2.5 shadow-2xl shadow-emerald-900/10 backdrop-blur-md dark:border-gray-700/80 dark:bg-gray-900/95 sm:px-4"
    >
      <div class="flex items-center gap-2 sm:gap-3">
        <!-- Status badge icon -->
        <div
          class="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors"
          :class="iconBoxClass"
        >
          <svg
            v-if="store.phase === 'listening'"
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
              d="M12 1.75a3.25 3.25 0 00-3.25 3.25v6a3.25 3.25 0 006.5 0v-6A3.25 3.25 0 0012 1.75z"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M18.5 10v1a6.5 6.5 0 01-13 0v-1M12 17.5v4.75M8 22.25h8"
            />
          </svg>
          <div
            v-else-if="store.isBusy && store.phase !== 'finishing'"
            class="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent"
          ></div>
          <svg
            v-else-if="store.phase === 'review'"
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
              d="M9 12.75l2.25 2.25L15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <svg
            v-else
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
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span class="text-sm font-bold text-gray-800 dark:text-gray-100">التسميع</span>
            <span
              class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
              :class="badgeClass"
            >
              <span
                v-if="store.phase === 'listening'"
                class="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500"
              ></span>
              {{ phaseLabel }}
            </span>
          </div>

          <!-- Model / analysis progress -->
          <div v-if="showProgress" class="mt-1.5">
            <div
              class="h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"
              role="progressbar"
              :aria-valuenow="progressWidth"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div
                class="h-full rounded-full bg-emerald-500 transition-all duration-200"
                :class="{ 'tasmee-indeterminate': progressIndeterminate }"
                :style="{ width: progressIndeterminate ? '40%' : `${progressWidth}%` }"
              ></div>
            </div>
            <p class="mt-1 text-[10px] leading-4 text-gray-500 dark:text-gray-400">
              {{ progressText }}
            </p>
          </div>

          <!-- Hint line -->
          <p
            v-else
            class="mt-0.5 text-[11px] leading-5 text-gray-500 dark:text-gray-400"
            :class="{ 'truncate': !store.isReview && !store.error }"
          >
            {{ hint }}
          </p>

          <!-- Start position: chosen before start, locked while a session runs -->
          <div
            v-if="store.verseStarts.length"
            class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]"
          >
            <label
              for="tasmee-start-verse"
              class="font-bold text-gray-500 dark:text-gray-400"
            >
              ابدأ من:
            </label>
            <select
              id="tasmee-start-verse"
              class="max-w-[190px] rounded-lg border border-gray-200 bg-white px-1.5 py-1 text-[10px] font-bold text-gray-700 outline-none transition-colors focus:border-emerald-500 disabled:cursor-default disabled:opacity-60 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              :value="store.startVerseKey"
              :disabled="!store.canChooseStart"
              @change="store.setStartVerse($event.target.value)"
            >
              <option v-for="verse in store.verseStarts" :key="verse.key" :value="verse.key">
                {{ verseLabel(verse) }}
              </option>
            </select>
            <button
              type="button"
              class="rounded-lg px-1.5 py-1 font-bold transition-colors disabled:cursor-default disabled:opacity-60"
              :class="
                store.pickingStart && store.canChooseStart
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300'
              "
              :disabled="!store.canChooseStart"
              :title="
                store.canChooseStart
                  ? store.pickingStart
                    ? 'إلغاء تحديد البداية من الصفحة'
                    : 'اضغط ثم اختر أول كلمة تريد البدء منها في الصفحة'
                  : 'بداية التسميع مثبتة لهذه الجلسة؛ أنهِ التسميع ثم أعد الدخول لتغييرها'
              "
              @click="store.toggleStartPicking()"
            >
              {{
                !store.canChooseStart
                  ? 'البداية مثبتة'
                  : store.pickingStart
                    ? 'إلغاء'
                    : 'تحديد كلمة'
              }}
            </button>
            <span
              v-if="store.startWordText"
              class="max-w-[120px] truncate text-gray-500 dark:text-gray-400"
              :title="store.startWordText"
            >
              «{{ store.startWordText }}»
            </span>
          </div>

          <!-- Live / review verdict chips -->
          <div
            v-if="showStats"
            class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold"
          >
            <span
              v-if="store.stats.ok"
              class="rounded-md bg-emerald-600/10 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
            >
              مطابق {{ store.stats.ok }}
            </span>
            <span
              v-if="store.stats.err"
              class="rounded-md bg-rose-600/10 px-1.5 py-0.5 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300"
            >
              خطأ {{ store.stats.err }}
            </span>
            <span
              v-if="store.stats.mutashabih"
              class="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
            >
              متشابه {{ store.stats.mutashabih }}
            </span>
            <span
              v-if="store.stats.pending"
              class="rounded-md bg-gray-500/10 px-1.5 py-0.5 text-gray-500 dark:bg-gray-400/10 dark:text-gray-400"
            >
              {{ store.isReview ? 'لم تُقرأ' : 'متبقٍ' }} {{ store.stats.pending }}
            </span>
            <span
              v-if="showLiveMeter"
              class="inline-flex items-center gap-1 px-1 text-emerald-700 dark:text-emerald-300"
            >
              <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
              يستمع
            </span>
          </div>

          <p
            v-if="store.isReview"
            class="mt-1.5 text-[10px] leading-4 text-amber-700/90 dark:text-amber-300/80"
          >
            نتيجة تقديرية للمراجعة — قد تخطئ، ولا تُغني عن العرض على معلم.
          </p>
          <p
            v-if="store.error"
            class="mt-1.5 text-[11px] leading-4 text-rose-600 dark:text-rose-400"
          >
            {{ store.error }}
          </p>
        </div>

        <!-- Primary action -->
        <button
          v-if="primary"
          type="button"
          class="shrink-0 rounded-xl px-3 py-2 text-xs font-bold shadow-sm transition-all active:scale-95 disabled:cursor-default disabled:opacity-60 sm:px-4"
          :class="primary.class"
          :disabled="primary.disabled"
          @click="primary.action?.()"
        >
          {{ primary.label }}
        </button>

        <!-- Info -->
        <button
          type="button"
          class="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-gray-100 hover:text-emerald-700 dark:hover:bg-gray-800 dark:hover:text-emerald-300 sm:flex"
          :class="{ 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-300': showInfo }"
          :aria-expanded="showInfo"
          aria-label="حول التسميع ومصدر النموذج"
          title="حول التسميع ومصدر النموذج"
          @click="showInfo = !showInfo"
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
              d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"
            />
          </svg>
        </button>

        <!-- Exit tasmee mode -->
        <button
          type="button"
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20 dark:hover:text-rose-400"
          aria-label="إنهاء وضع التسميع"
          title="إنهاء وضع التسميع"
          @click="store.disable()"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="1.8"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Info toggle for narrow screens -->
      <button
        type="button"
        class="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg py-1 text-[10px] font-bold text-gray-400 transition-colors hover:bg-gray-50 hover:text-emerald-700 dark:hover:bg-gray-800 sm:hidden"
        @click="showInfo = !showInfo"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="h-3.5 w-3.5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="2"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"
          />
        </svg>
        {{ showInfo ? 'إخفاء المعلومات' : 'حول التسميع ومصدر النموذج' }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useTasmeeStore } from '@/stores/tasmeeStore'
import { chapters } from '@/chapters'

const store = useTasmeeStore()
const showInfo = ref(false)

const verseLabel = (verse) => {
  const [surahNo, ayahNo] = String(verse.key).split(':')
  const surahName = chapters[Number(surahNo)]?.name || `سورة ${surahNo}`
  return `${surahName} · ${Number(ayahNo).toLocaleString('ar-EG')}`
}

const phaseLabel = computed(() => {
  switch (store.phase) {
    case 'loading-model':
      return store.modelProgress.total
        ? `تحميل النموذج ${store.modelPercent}%`
        : 'تحميل النموذج'
    case 'compiling':
      return 'تهيئة النموذج'
    case 'starting':
      return 'تجهيز الميكروفون'
    case 'listening':
      return 'يستمع الآن'
    case 'finishing':
      return 'تحليل أخير'
    case 'review':
      return 'المراجعة'
    case 'error':
      return 'خطأ'
    default:
      return 'جاهز'
  }
})

const badgeClass = computed(() => {
  switch (store.phase) {
    case 'listening':
      return 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300'
    case 'review':
      return 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
    case 'error':
      return 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300'
    case 'idle':
      return 'bg-gray-500/10 text-gray-500 dark:bg-gray-400/10 dark:text-gray-400'
    default:
      return 'bg-amber-500/10 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300'
  }
})

const iconBoxClass = computed(() => {
  if (store.phase === 'listening') {
    return 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300'
  }
  if (store.phase === 'error') {
    return 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300'
  }
  if (store.phase === 'review') {
    return 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
  }
  return 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300'
})

const busyLoad = computed(
  () => store.phase === 'loading-model' || store.phase === 'compiling',
)

const showProgress = computed(
  () => busyLoad.value || store.phase === 'finishing',
)

const progressIndeterminate = computed(
  () =>
    store.phase === 'compiling' ||
    store.phase === 'finishing' ||
    (store.phase === 'loading-model' && !store.modelProgress.total),
)

const progressWidth = computed(() => {
  if (store.phase === 'loading-model') return store.modelPercent
  return 100
})

const mb = (bytes) => (bytes / (1024 * 1024)).toFixed(1)

const progressText = computed(() => {
  if (store.phase === 'loading-model') {
    const { loaded, total } = store.modelProgress
    if (total) {
      return `تحميل النموذج الصوتي المحلي ${store.modelPercent}% (${mb(loaded)} / ${mb(total)} م.ب) — يُحفظ للاستخدام دون اتصال.`
    }
    if (loaded) {
      return `تحميل النموذج الصوتي المحلي… (${mb(loaded)} م.ب) — يُحفظ للاستخدام دون اتصال.`
    }
    return 'تحميل النموذج الصوتي المحلي…'
  }
  if (store.phase === 'compiling') {
    return 'تهيئة النموذج الصوتي داخل المتصفح (مرة واحدة لكل جلسة تطبيق)…'
  }
  if (store.phase === 'finishing') {
    return 'جارٍ تحليل بقية الصوت وإصدار نتيجة المراجعة…'
  }
  return ''
})

const hint = computed(() => {
  switch (store.phase) {
    case 'idle':
      return store.pickingStart
        ? 'اضغط على أول كلمة تريد البدء منها في الصفحة (الكلمات ظاهرة مؤقتًا للاختيار).'
        : 'اختر بداية التسميع ثم اضغط «بدء التسميع» واقرأ من حفظك.'
    case 'starting':
      return 'جارٍ تجهيز الميكروفون…'
    case 'listening':
      return 'اقرأ الآيات بصوت واضح، وستُكشف الكلمات تدريجيًا حسب مطابقتها.'
    case 'finishing':
      return 'جارٍ إنهاء الاستماع وتحليل التسجيل…'
    case 'review':
      return 'راجع الكلمات الملوّنة: الأخضر مطابق، الأحمر يحتاج مراجعة، والكهرماني موضع متشابه.'
    case 'error':
      return 'تعذر إكمال التسميع. راجع الرسالة ثم أعد المحاولة أو أنهِ الوضع.'
    default:
      return ''
  }
})

const showStats = computed(
  () =>
    store.results.length > 0 &&
    ['starting', 'listening', 'finishing', 'review'].includes(store.phase),
)

const showLiveMeter = computed(
  () => store.phase === 'listening' || store.phase === 'finishing',
)

const primary = computed(() => {
  switch (store.phase) {
    case 'idle':
      return {
        label: 'بدء التسميع',
        class: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-600/20',
        action: () => store.start(),
        disabled: false,
      }
    case 'error':
      return {
        label: 'إعادة المحاولة',
        class: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-600/20',
        action: () => store.start(),
        disabled: false,
      }
    case 'loading-model':
    case 'compiling':
      return {
        label: 'إلغاء',
        class: 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700',
        action: () => store.disable(),
        disabled: false,
      }
    case 'starting':
    case 'listening':
      return {
        label: 'إيقاف والمراجعة',
        class: 'bg-rose-600 text-white hover:bg-rose-700 shadow-rose-600/20',
        action: () => store.stop(),
        disabled: false,
      }
    case 'finishing':
      return {
        label: 'جارٍ التحليل…',
        class: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
        action: null,
        disabled: true,
      }
    case 'review':
      return {
        label: 'إعادة المحاولة',
        class: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-600/20',
        action: () => store.restart(),
        disabled: false,
      }
    default:
      return null
  }
})
</script>

<style scoped>
.tasmee-fade-enter-active,
.tasmee-fade-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}
.tasmee-fade-enter-from,
.tasmee-fade-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

.tasmee-indeterminate {
  animation: tasmee-indeterminate 1.2s ease-in-out infinite;
}
@keyframes tasmee-indeterminate {
  0% {
    transform: translateX(-120%);
  }
  100% {
    transform: translateX(320%);
  }
}
</style>
