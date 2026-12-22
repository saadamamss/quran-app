# Project Status

> Snapshot of health, features, and metrics. **Last analyzed: 2026-12-22.**
> Update this file whenever behavior or priorities change.
> **Branch:** `tasmee`.

---

## 1. Health dashboard

| Check | Result | Evidence |
|-------|--------|----------|
| Production build | ✅ Pass | `npm run build` → `✓ 117 modules transformed`, ~4.4 s (+ pack step); `dist/assets/tasmeeWorker-*.js` 63.93 KB |
| Bundle size | ✅ Reasonable | JS 340.30 kB (115.09 kB gzip), CSS 49.98 kB (11.38 kB gzip) |
| Dev server | ✅ Expected to run | `npm run dev` (predev packs bundles) — not re-verified this session |
| Unit tests | ⚠️ Tasmee only | `npm run test:tasmee` → 27 Node self-checks pass (reference/aligner/next-page detector/fbank/resampler); no full-app runner |
| Lint | ❌ None | No ESLint configured |
| Type checking | ❌ None | Plain JS + `jsconfig.json` aliases only |
| Formatting | ✅ Prettier | `npm run format` |
| Dataset validation | ✅ Pass | `npm run data:validate` → 604 pages, 83,665 words, 6,236 tasmee verses / 77,433 words / 311,886 tokens (legacy `mut` indexing retained in data, unused by runtime) |
| Offline bundles | ✅ Pass | `node scripts/pack-resources.mjs --check` → 47 `QFB2` bundles, 604 pages, 49.0 MB |
| PWA generation | ⚠️ Builds with gaps | SW precache 617 entries (4,303.59 KiB, includes schema v2 page JSON + worklet); manifest icons still missing; model/ORT cached on first tasmee use |
| Git working tree | ✅ Clean after commit | Tasmee + schema v2 data changes committed on `tasmee` |

> **Build note:** the first build failed on Linux because `node_modules` contained the **Windows** Rollup binary (`rollup-win32-x64-msvc`). Installing `@rollup/rollup-linux-x64-gnu@4.44.0` (no tracked-file change) fixed it. See [DEV_GUIDE.md](./DEV_GUIDE.md#5-debugging-tips).

---

## 2. Feature matrix

| Feature | Status | Where | Notes |
|---------|--------|-------|-------|
| Render 604-page Mushaf | ✅ Working | `MushafSlider`, `MushafPage` | Precomputed lines from local JSON; per-page fonts |
| RTL page swiping | ✅ Working | `MushafSlider` | Swiper `rtl: true` |
| Single-page reader | ✅ Working | `MushafSlider` | One page at every width (`slidesPerView: 1`); full-bleed main with no padding or rounded card |
| Page persistence | ✅ Working | `quranStore.currentPage` | Restored on reload; initial slide = page − 1 |
| Surah navigation | ✅ Working | `SurahList` + `FPCH` | Jumps to surah start page |
| Juz navigation | ✅ Working | `JuzList` + `JUZ` | Jumps to juz start page |
| Page header (juz + surah) | ✅ Working | `MushafPage` | From `pageData.juz` / `pageData.surahs` |
| Basmalah rendering | ✅ Working | Precomputed page data + `basmalah.vue` | Surah 9 has none; page 1 has no duplicate |
| Surah-name header lines | ✅ Working | Precomputed page data | Chapters resolved at generation time |
| Hizb / rub' markers | ✅ Working | `MushafPage` + `pageData.hizbLine` | Precomputed label + line |
| Word click → modal | ✅ Working | `MushafPage` → `AyahModal` | Opens on `selectedAyahKey` |
| Translation (EN) | ✅ Working | `AyahModal` | `en.sahih` |
| Tafsir (Muyassar) | ✅ Working | `AyahModal` | `ar.muyassar` |
| Reciter selection | ✅ Working | `AudioPlayer` + `audioStore` | 6 reciters, persisted |
| Play / pause / prev / next | ✅ Working | `AudioPlayer` + `audioStore` | Per-ayah audio |
| Continuous playback | ✅ Working | `audioStore.playNextAyah` | Default ON, persisted |
| Auto page flip during audio | ✅ Working | `audioStore.playAyah` | Flips when ayah page differs |
| "Listen to page" floating button | ⚠️ Works when page loaded | `AudioPlayer.startPlayback` | Needs `pageFirstVerseKeys[currentPage]` |
| Search ayahs | ⚠️ Works, API-dependent | `SearchBar` | Assumes `page` in results |
| Bookmarks (add/remove/list) | ✅ Working | `quranStore` + `BookmarksList` | Persisted |
| Bookmark → jump to ayah | ❌ Missing | `BookmarksList.goToBookmark` | Only opens modal, no page navigation |
| App shell | ✅ Working | `layouts/default.vue` | Full-bleed reader with floating top bar hidden by default (toggled by clicking main) + overlay sidebar (search/suwar/juz/bookmarks) + tasmee toggle |
| Tasmee mode (تسميع) | ✅ Working | `tasmeeStore`, `TasmeeDock`, `MushafPage`, services | Local-only mic → fbank → ONNX phoneme model → skeleton alignment; masks page words, progressive reveal with `ok`/`err` verdicts, automatic page turn as soon as the next page's opening word is heard (same session continues), final review (unheard words muted), restart/stop/exit, page/swipe/audio/click gating. Start position selectable by verse or by tapping a word before starting (locked once started). Approximate aid, not a grade |
| Tasmee data (schema v2) | ✅ Working | `scripts/augment-pages.mjs` + page JSON `tasmee` | 6,236 verses / 77,433 words / 311,886 tokens; gmap for 4 merged-glyph verses (`2:181`, `8:6`, `13:37`, `37:130`); legacy `mut` flags remain in data but are ignored by the runtime |
| Tasmee offline model cache | ✅ Working | `tasmeeWorker.js` + Cache `tasmee-model` + SW route | First use downloads ~83 MB (ONNX + ORT `.mjs`/`.wasm`) and caches it; offline reload/start reaches `listening`; zero external requests |
| Dark mode | ✅ Working | `ThemeToggle` + `index.html` | No flash on load; toggle in floating top bar |
| Settings (font size / translation) | ⚠️ Partial | `quranStore.settings` | Stored but no UI controls consume `fontSize`/`translation`; the old no-op gear button was removed with the top bar |
| PWA install | ⚠️ Partial | `vite.config.js` | Manifest icons missing |
| Offline pack prep screen | ✅ Working | `OfflinePrep.vue` + `offlinePackService` | First launch offers download of 47 bundles (~49 MB) into IndexedDB; progress, pause/resume, partial-pack resume, skip; after prep zero page/font network requests |
| Offline reading | ✅ Working | Offline pack / SW precache + runtime font cache | Prepared: all 604 pages + fonts from IndexedDB offline. Skipped: page text/app shell precached, each page font cached on first view |
| Routing to views | ❌ Dead | `default.vue` | No `<router-view>` for children |
| Keyboard navigation | ⚠️ Swiper Keyboard module enabled | `MushafSlider` | Arrow keys may work; not documented/tested |
| Accessibility | ❌ Weak | Many components | Icon-only buttons lack labels; clickable spans not focusable; no focus trap in modal |

---

## 3. Code metrics

| Metric | Value |
|--------|-------|
| Source files in `src/` (`.vue/.js/.css`) | **46** |
| Total source lines in `src/` | **8,772** |
| Largest logic file | `src/utils/Hizb.js` (1,461) |
| Largest component | `src/components/MushafPage.vue` (581) |
| Components | 16 (12 active, 4 legacy) |
| Stores | 5 (3 active incl. `tasmeeStore`, 2 legacy) |
| Views | 3 (all stubs) |
| External API hosts | 2 runtime (`alquran.cloud`, `islamic.network`) + `qurancdn` (build-time only); no external texture host |
| Public font files | 604 page fonts + 6 extras (~49 MB); packed at build into 47 bundles (~49 MB incl. schema v2 JSON, gitignored) |
| Generated page files | 604 JSON (~3.44 MB raw, schema v2) |
| Public tasmee assets | ONNX model ~72.7 MB + ORT `.mjs`/`.wasm` ~11.2 MB + tokens/meta/license (~83 MB total) |
| Offline pack (IndexedDB) | 604 schema v2 page records + 604 font buffers (~49 MB when complete) |
| Tasmee model cache | Cache Storage `tasmee-model` (~83 MB after first tasmee session) |
| Precache entries (build) | 617 (~4.2 MB) |

### Source line breakdown (top files)

| File | Lines |
|------|------:|
| `src/utils/Hizb.js` | 1,461 |
| `src/chapters.js` | 1,031 |
| `src/components/MushafPage.vue` | 581 |
| `src/components/TasmeeDock.vue` | 517 |
| `src/services/offlinePackService.js` | 465 |
| `src/components/OfflinePrep.vue` | 368 |
| `src/stores/tasmeeStore.js` | 364 |
| `src/components/AyahModal.vue` | 351 |
| `src/services/tasmee/tasmeeWorker.js` | 348 |
| `src/components/AudioPlayer.vue` | 292 |

---

## 4. Data completeness

| Dataset | Entries | Complete? |
|---------|---------|-----------|
| `chapters` | 114 | ✅ |
| `FPCh` (surah start pages) | 114 | ✅ |
| `JUZ` | 30 | ✅ |
| `hizpdata` | 240 rub' entries (sampled) | ✅ appears complete |
| `clines` | 11 pages | ⚠️ only pages needing centering |
| Page fonts | 604 | ✅ |
| Tasmee reference (`tasmee-verses.json` → page `tasmee`) | 6,236 verses / 77,433 words / 311,886 tokens (plus legacy `m`/`mut` fields kept for data compatibility, unused by runtime) | ✅ |

---

## 5. Risk summary

| Risk | Severity | Link |
|------|----------|------|
| Tasmee verdicts are approximate; model/alignment can mark valid recitation wrong (e.g. connected hamzat wasl handled specially, other consonant confusions remain) | Medium | [ISSUES #21](./ISSUES.md#21-tasmee-verdicts-are-approximate) |
| First tasmee use downloads ~83 MB model/ORT (cached afterward); memory/CPU cost on low-end devices | Low | [ISSUES #21](./ISSUES.md#21-tasmee-verdicts-are-approximate) |
| Skipped prep: unread pages need one font fetch (78 KB) before offline use | Low | [ISSUES #3](./ISSUES.md#3-precache-size) |
| Missing PWA icons | Medium | [ISSUES #1](./ISSUES.md#1-missing-pwa-icons) |
| Dead routes / views | Medium | [ISSUES #5](./ISSUES.md#5-routing-is-dead) |
| Bookmark cannot jump to page | Medium | [ISSUES #6](./ISSUES.md#6-bookmarks-cannot-jump-to-the-ayah-page) |
| No full-app tests / lint / types (tasmee pure pipeline has Node tests) | Medium (long-term) | [ISSUES #11](./ISSUES.md#11-no-full-app-tests-lint-or-type-checking) |
| Dead files with latent errors | Low | [ISSUES #8](./ISSUES.md#8-dead-files-with-latent-errors) |

---

## 6. Bottom line

The **core reading experience is solid and the build is healthy**, and **tasmee (تسميع)** is now
available as a fully local, offline-capable recitation aid: the page is masked, microphone audio
is processed in a worker by the local Quran phoneme model (no audio leaves the device), verified
words reveal progressively with `ok`/`err` verdicts, the page turns automatically when the next
page's opening word is heard (same session continues), and final review mutes unheard words. The one-time offline pack still stores all 47 bundles into IndexedDB for zero-request
reading; first tasmee use additionally caches the ~83 MB model/ORT in `tasmee-model` so later
sessions work offline. Key remaining work:
1. Improve alignment robustness / clearly communicate approximate verdicts (teacher review flow).
2. Fix navigation consistency (bookmark jumps).
3. Remove dead code and consolidate stores.
4. Add full-app tests/lint and a settings UI (including managing the offline pack and model cache).

See the prioritized plan in [ISSUES.md](./ISSUES.md#roadmap).
