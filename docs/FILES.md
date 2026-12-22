# File-by-file Reference

> Purpose of every tracked source file, key functions, and whether it is **active**, **legacy**, or **stub**.
>
> Legend: ✅ active · ⚠️ partially used / fragile · 🗑️ unused (safe to remove) · 📦 data only

---

## Entry & shell

| File | Status | Purpose | Key items |
|------|--------|---------|-----------|
| `index.html` | ✅ | RTL document shell. Pre-paint theme script, global `@font-face` declarations. | `#app`, inline dark-mode bootstrap, `surah-name` / `othmani` / `thuluth` fonts |
| `src/main.js` | ✅ | App bootstrap. | `createApp`, `createPinia`, `router`, `mount('#app')`, `registerSW({ immediate: true })` |
| `src/App.vue` | ✅ | Root component. Gates the reader on the offline pack, then mounts the router outlet + global overlays (`AudioPlayer` hidden while tasmee is active, `TasmeeDock` always mounted). | `<OfflinePrep v-if="!appReady" @done="appReady = true" />`; then `<router-view/>`, `<AyahModal/>`, `<AudioPlayer v-if="!tasmeeStore.enabled"/>`, `<TasmeeDock/>`; applies persisted theme on mount |
| `src/router/index.js` | ⚠️ | Route table (nested under `DefaultLayout`). Children never render because layout lacks `<router-view>`. | `/` → home, `/surah/:number` → surah, `/bookmarks` → bookmarks |
| `src/layouts/default.vue` | ✅ | Main app shell (full-bleed reader; floating top bar hidden by default). | Floating top bar (brand, sidebar toggle, tasmee toggle, `<ThemeToggle/>`) toggled by clicking main; overlay sidebar with `<SearchBar/>` + tabs (locked notice during tasmee); full-bleed `<MushafSlider/>` |
| `src/assets/main.css` | ⚠️ | Tailwind entry + starter CSS. | `@import './base.css'`; note `body { display:flex }` at ≥1024px (starter leftover) |
| `src/assets/base.css` | ⚠️ | Tailwind directives + Vue starter palette. | `@tailwind base/components/utilities`, CSS variables, body typography |
| `src/assets/logo.svg` | 🗑️ | Vue starter asset. | — |

---

## Components

### Active

| File | Purpose | Key functions / notes |
|------|---------|----------------------|
| `src/components/OfflinePrep.vue` | **Start / prep screen.** Checks the offline pack; if not ready shows download / resume / skip UI with progress, pause, retry and completion states. | `startDownload` (AbortController + `offlinePackService.downloadPack`), `pauseDownload`, `finish` (emits `done`; also used by skip), status/phase refs, Arabic progress copy |
| `src/components/MushafSlider.vue` | Swiper of 604 pages, one visible page at every width. Locks swipe/keyboard navigation while tasmee is active. | `onSwiperInit` (registers swiper in store), `onSlideChange` (writes `currentPage = activeIndex + 1`), `isActive(page)` (current ±1 render/preload window), `goToPage` (`slideTo(page - 1)`), `:keyboard`/`:allow-touch-move` disabled in tasmee |
| `src/components/MushafPage.vue` | **Core renderer.** Loads the precomputed page JSON, injects the page font, renders `pageData.lines`. In tasmee mode masks/reveals words with verdict classes (incl. `gmap` merged glyphs), hides pre-start words' mask, marks the start word on `startPage`, supports clicking a word in picker mode, and gates clicks/hover; local CSS `.paper-texture`. | `loadFont`/`fontService`, `loadPageData`, `lines`/`surahs`/`juzName`/`hizbLine`/`hizbLabel`/`hizbNumber`, `tasmeeActive`, `glyphWordMap`, `mappedFlatIndices`, `wordVerdict`/`wordClass`/`wordTitle` (offset by `activeWordOffset`, pending masked/review muted, ok/err, start marker only on `startPage`/candidates), `onWordClick` (sets start in picker), `wordhovered/wordunhovered` (gated) |
| `src/components/TasmeeDock.vue` | Floating bottom dock for tasmee: phase badge/progress, start verse select + **تحديد كلمة** picker (locked after start), live/review stats, primary actions (start/stop/retry/cancel/exit), info popover with model credit, license/no-profit, teacher disclaimer. | computed `phaseLabel`, `badgeClass`, `primary`, `progressText`, `hint`, `showStats`; `verseLabel`; store actions/getters `setStartVerse`, `toggleStartPicking`, `canChooseStart`, `start/stop/restart/disable` |
| `src/components/AudioPlayer.vue` | Bottom playback bar + reciter picker + continuous toggle. Also a floating "listen to page" button. | `startPlayback` (selected ayah → else first verse of page), `currentSurahName`, `currentReciterName` |
| `src/components/AyahModal.vue` | Ayah detail sheet: Arabic, English translation, Muyassar tafsir, listen, bookmark. | `fetchAyahDetails` (3 API calls), `toggleAudio`, `toggleBookmark`, `isBookmarked`, `activeTab` |
| `src/components/SearchBar.vue` | Debounced ayah search with dropdown. | `handleInput` (500 ms, min 3 chars), `performSearch`, `goToResult`, local `vClickOutside` directive |
| `src/components/SurahList.vue` | List of 114 surahs; jumps to surah start page. | `selectSurah` (uses `FPCh[number-1]`), `isCurrentSurah` |
| `src/components/JuzList.vue` | List of 30 juz; jumps to start page. | `selectJuz`, `isCurrentJuz` |
| `src/components/BookmarksList.vue` | Sidebar bookmark cards with delete. | `goToBookmark` (only sets `selectedAyahKey` — does **not** navigate to page) |
| `src/components/ThemeToggle.vue` | Light/dark switch (styled for the icon rail). | `toggleTheme`, `darkMode`, Arabic `title`/`aria-label` |
| `src/components/basmalah.vue` | SVG basmalah glyph. | Inline SVG path, `currentColor` |

### Legacy / unused

| File | Status | Why unused / issue |
|------|--------|--------------------|
| `src/components/SideNav.vue` | 🗑️ | Older sidebar; `default.vue` implements its own sidebar. |
| `src/components/MushafDisplay.vue` | 🗑️ | Older 2-column renderer. Imports `Ayah.vue` but template uses `<ayah-display>` (unresolved). Never imported. |
| `src/components/Ayah.vue` | 🗑️ | Simple ayah display used only by `MushafDisplay`. |
| `src/components/AyahDisplay.vue` | 🗑️ | Older surah viewer. Contains a **stray `c` statement** in `<script setup>` (ReferenceError if ever mounted). Never imported. |

---

## Stores

| File | Status | Purpose |
|------|--------|---------|
| `src/stores/quranStore.js` | ✅ | Reader state: bookmarks, current page/surah, settings, selected ayah, page→first-verse map, swiper instance. Storage key `quran_app_data_v2`. |
| `src/stores/audioStore.js` | ✅ | Reciter, playback element, continuous mode, next/prev. Storage key `quran_audio_data_v2`. |
| `src/stores/bookmarks.js` | 🗑️ | Duplicate bookmark store (`quran-bookmarks` key). Never imported. |
| `src/stores/counter.js` | 🗑️ | Vue starter demo store. Never imported. |
| `src/stores/tasmeeStore.js` | ✅ | Tasmee session state + worker/capture orchestration: `enable`, `start`, `stop`, `restart`, `disable`, `toggle`, `setStartWord`, `setStartVerse`, `toggleStartPicking`; start word/verse/options and `startLocked`/`pickingStart`, `startPage`/`activeWordOffset`, phases, `sid` session guard, results/stats, model download progress, next-page preloading + `detectNextPage` auto advance as soon as the next page's opening word is heard, keeping the same session. Not persisted. |

---

## Services

| File | Status | Purpose |
|------|--------|---------|
| `src/services/localPageService.js` | ✅ | Loads page JSON: tries `offlinePackService.getPage(n)` (IndexedDB) first, else `public/data/pages/{n}.json`; in-memory cache + in-flight dedupe; `preload()` for neighbouring pages. |
| `src/services/fontService.js` | ✅ | Loads per-page font bytes from `offlinePackService.getFont(n)` (IndexedDB) or `fetch('/fonts/p{n}.woff2')`, builds a `FontFace`, awaits `face.load()`, adds to `document.fonts`, injects `.p{N}-v1` class. Dedupes/preloads; gated render because glyphs are private-use codepoints. |
| `src/services/offlinePackService.js` | ✅ | IndexedDB `quran-mushaf-pack` (`pages`, `fonts`, `meta`): `getStatus()`, `downloadPack({ onProgress, signal })` (47 bundles, 2 concurrent, retries, atomic per bundle, resumable), `getPage(n)`, `getFont(n)` (cross-realm ArrayBuffer safe), `clearPack()`. Constants `TOTAL_PAGES = 604`, `PAGES_PER_BUNDLE = 13`, `BUNDLE_COUNT = 47`. |
| `src/services/quranServices.js` | ✅ | `getSurahs()`, `getSurah(n, translation)`, `search(q)` (alquran.cloud). The old quran.com `getPage(n)` wrapper was removed with the local-dataset migration. |
| `src/services/tasmee/audioCapture.js` | ✅ | Mic capture: 16 kHz AudioWorklet preferred (local `public/tasmee/worklet.js`), device-rate + `StreamResampler` fallback (Firefox), ScriptProcessor fallback; Arabic error messages; cleanup. |
| `src/services/tasmee/resampler.js` | ✅ | `StreamResampler` streaming linear-interpolation resampler (block-boundary safe); used when AudioContext runs at device rate. |
| `src/services/tasmee/fbank.js` | ✅ | `StreamingFbank` Kaldi-compatible 80-dim filterbank (25 ms/10 ms, Povey window, preemph 0.97, 512 FFT, mel 20..Nyquist−400, snip_edges=false); verified vs Python. |
| `src/services/tasmee/tasmeeWorker.js` | ✅ | Dedicated worker (bundled `?worker`): loads/caches ONNX model + local ORT via Cache API `tasmee-model`, runs chunked Zipformer + greedy CTC, emits `tokens`; serialized `sid` job queue. |
| `src/services/tasmee/aligner.js` | ✅ | `buildPageReference(page)` (incl. `hasBasmalah`), `sliceReference(ref, startWord)`, `referenceVerseStarts(ref)`, `tokensToSkeletonChars`, `alignObserved(ref, observed, {final})`, `detectNextPage(ref, observed, {previousRef,...})` (anchored early opening-word probe with 16/64-consonant fallbacks + previous-page gate → `nextStart`), `pageVerseOrder`, `BASMALAH_SKELETON`; semi-global consonant DP → per-word pending/ok/err; tolerant elided word-initial hamzat wasl. |
| `src/services/tasmee/skeleton.js` | ✅ | Arabic diacritic stripping + consonant-skeleton normalization; `TOKEN_SKELETONS` per 251-token vocab. |
| `src/services/tasmee/tokenTable.js` | ✅ | `TOKENS` (251 entries) + `BLANK_ID = 250` from `public/models/tokens.txt`. |
| `src/services/tasmee/modelIo.json` | 📦 | Model I/O names/shapes/cache states/chunking used by the worker (bundled). |

---

## Scripts

| File | Purpose |
|------|---------|
| `scripts/fetch-pages.mjs` | Generates the 604 lean v1-layout page JSON files + manifest from the quran.com CDN API (resumable; flags for only/range/concurrency/out/retries). Always followed by `data:augment` (schema v2). |
| `scripts/augment-pages.mjs` | Merges `scripts/data/tasmee-verses.json` into every page (`schemaVersion: 2`, `tasmee` words/tokens/bounds/gmap plus legacy `mut` fields retained in data) and updates manifest stats. Flags `--check`, `--dir`, `--reference`; idempotent. Run via `npm run data:augment` after fetch. |
| `scripts/data/tasmee-verses.json` | Committed tasmee reference (6,236 verses / 77,433 words / 311,886 base64 token bytes; legacy `m` fields remain but the runtime ignores them). |
| `scripts/validate-pages.mjs` | Validates all page files, schema v2, tasmee bounds/tokens/gmap (and legacy `mut` when present), verse order, basmalah rules, manifest, and compares against the live API with `--compare`. |
| `scripts/pack-resources.mjs` | Packs page fonts + page JSON into 47 gitignored bundles (`public/font-bundles/b1.bin … b47.bin`, ~49 MB: `QFB2` magic, format version 2, validates schema v2 + tasmee). Runs via `predev` / `prebuild` / `npm run resources:pack`; flags `--check`, `--force`; reuses bundles newer than their sources. |
| `scripts/test-tasmee.mjs` | Node self-checks (`npm run test:tasmee`, 27 tests): reference/aligner cases (exact/partial/wrong/early-stop/hamzat wasl, mid-page/next-surah slice), next-page detector (all 603 transitions, no current-page false positives, omitted/recited basmalah, delayed windows, mid-page slice starts, 10% probe substitutions), token vocab, streaming fbank vs offline, resampler block boundaries. |

---

## Views (stubs)

| File | Status | Notes |
|------|--------|-------|
| `src/views/HomeView.vue` | 🗑️ | Renders `<h1>Home</h1>`. Never shown (no `<router-view>` in layout). |
| `src/views/SurahView.vue` | 🗑️ | "This is an about page" placeholder. Never shown. |
| `src/views/BookmarksView.vue` | 🗑️ | Empty `<template>`. Never shown. |

---

## Data / utils (📦 data only unless noted)

| File | Status | Contents |
|------|--------|----------|
| `src/chapters.js` | 📦 | `chapters` object keyed 1–114: `name`, `transliteration_en`, `translation_en`, `total_verses`, `revelation_type`, `juz`. |
| `src/utils/FPCH.js` | 📦 | `FPCh` array (114 entries): first page of each surah. |
| `src/utils/JUZ.js` | 📦 | `JUZ` object (1–30): `{ name, startpage, startatchapt }`. |
| `src/utils/Hizb.js` | 📦 | `hizpdata` (page → hizb/rub/position) and `pageshashizbnumber` (pages that show a rub marker). |
| `src/utils/CLines.js` | 📦 | `clines` map of page → line numbers that must be center-aligned. |

---

## Config & tooling

| File | Purpose | Notes |
|------|---------|-------|
| `package.json` | Scripts + deps. | `predev` & `prebuild` (run `scripts/pack-resources.mjs`), `dev`, `build`, `preview`, `format`, `data:fetch`, `data:augment`, `data:validate`, `resources:pack`, `test:tasmee`; deps include `onnxruntime-web@^1.22.0`. |
| `vite.config.js` | Vite plugins + alias + PWA/Workbox. | `@` → `src`; precaches JS/CSS/HTML/icons/ttf + all 604 page JSON (schema v2) + 2 small UI fonts + tasmee worklet (617 entries / ~4.2 MB), excludes page fonts, `.bin` bundles and `models/**`; runtime `CacheFirst` for `/fonts/p*.woff2` (fallback), `/models/*` (`tasmee-model`), alquran.cloud, islamic.network. |
| `tailwind.config.js` | Tailwind theme. | `darkMode: 'class'`, `fontFamily.arabic`, `quran.*` colors. Written as CJS inside an ESM package (works via loader, inconsistent). |
| `postcss.config.js` | PostCSS plugins. | `tailwindcss`, `autoprefixer`. |
| `jsconfig.json` | Editor path alias. | `@/*` → `./src/*`. |
| `.prettierrc.json` | Format rules. | No semicolons, single quotes, width 100. |
| `.gitignore` | Ignores. | `node_modules`, `dist`, logs, editor dirs. |
| `.vscode/` | Editor settings. | Not tracked except extensions/settings. |

---

## Generated / external (not in git)

| Path | Notes |
|------|-------|
| `node_modules/` | Installed deps. May contain platform-specific Rollup binary (see DEV_GUIDE troubleshooting). |
| `dist/` | Build output (gitignored). Includes `font-bundles/` copied from `public/`. |
| `public/font-bundles/b1.bin … b47.bin` | Generated by `scripts/pack-resources.mjs` on `predev`/`prebuild`; gitignored. Downloaded once by the prep screen and unpacked into IndexedDB. |
| `public/fonts/p1.woff2 … p604.woff2` | Committed per-page fonts served at `/fonts/p{N}.woff2`; source for the bundles. |
| `public/fonts/{sura_names,thuluth,UthmanicHafs1Ver18,Untitled1}` + 2 KFGQPC TTFs | UI/header fonts. |
| `public/models/quran_phoneme_zipformer.onnx` (~72.7 MB), `ort/*.{mjs,wasm}` (~11.2 MB), `tokens.txt`, `model-io.json`, `LICENSE` | Committed local tasmee model assets + license; excluded from precache/bundles, cached at runtime in `tasmee-model`. |
| `public/tasmee/worklet.js` | Local AudioWorklet capture processor; precached with app shell. |
| IndexedDB `quran-mushaf-pack` (browser profile) | Runtime offline pack: `pages` (604 parsed schema v2 JSON objects), `fonts` (604 ArrayBuffers), `meta` (`version: 2`). Not a repo file. |
| Cache Storage `tasmee-model` (browser profile) | Runtime tasmee model/ORT cache (ONNX + ORT `.mjs`/`.wasm`), ~83 MB after first tasmee session. Not a repo file. |
