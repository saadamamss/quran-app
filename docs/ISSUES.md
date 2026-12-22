# Issues, Technical Debt & Roadmap

> A prioritized register of bugs, risks, and improvements. Each item has an ID, severity, evidence, cause, and a suggested fix.
>
> Severity: **🔴 High** (user-visible breakage / data risk) · **🟠 Medium** (degraded UX / maintenance) · **🟡 Low** (cleanup / polish)

---

## Quick index

| ID | Severity | Issue | Area |
|----|----------|-------|------|
| 1 | 🟠 | Missing PWA icons | PWA |
| 2 | ✅ | Offline reading (fixed in M3) | PWA / data |
| 3 | ✅ | ~48 MB PWA precache (fixed: fonts on demand + one-time offline pack) | PWA / perf |
| 4 | ✅ | Desktop page navigation off-by-one (fixed: single-page view, unified slide math) | Navigation |
| 5 | 🟠 | Routing is dead (no `<router-view>`) | Routing |
| 6 | 🟠 | Bookmarks cannot jump to the ayah page | Bookmarks |
| 7 | ✅ | Side effect inside a computed (fixed in M2) | State |
| 8 | 🟡 | Dead files with latent errors | Cleanup |
| 9 | 🟡 | Duplicate bookmark stores / unused deps | Cleanup |
| 10 | 🟠 | Settings UI missing; stored settings unused | Feature |
| 11 | 🟠 | No full-app tests, lint, or type checking (tasmee has Node self-checks) | Quality |
| 12 | 🟡 | Swiper `virtual` configured but unused | Perf |
| 13 | 🟡 | Audio lacks progress/seek; refetches per ayah | Audio |
| 14 | 🟡 | Hard-coded audio reciter in modal | Audio |
| 15 | 🟡 | Fragile word-hover highlight | UI |
| 16 | 🟡 | API query typo `chizb_number` | Data |
| 17 | ✅ | CORS workaround headers in page service (fixed) | Data |
| 18 | 🟡 | Accessibility gaps | A11y |
| 19 | 🟡 | Starter CSS leftovers may affect layout | Styling |
| 20 | 🟡 | Modal refetches on every open | Perf |
| 21 | 🟠 | Tasmee verdicts are approximate; model/alignment false errors | Tasmee |

---

## 🔴 High severity

### 2. Offline reading — ✅ Fixed (M3)
- **Was:** page text came from `api.qurancdn.com`, which Workbox did not cache; offline pages failed.
- **Now:** page text loads from `public/data/pages/{n}.json` via `localPageService`, and `vite.config.js` includes `json` in `globPatterns`. Build precaches all 604 page files + manifest (~1 MB) plus the fonts, so reading works offline.
- **Remaining:** audio/tafsir are still cache-on-first-use.

### 3. Precache size — ✅ Fixed (fonts on demand + one-time offline pack)
- **Was:** `globPatterns` included `woff2`, so all 604 page fonts (~46 MB) were precached at
  install: `precache 1222 entries (49192 KiB)`.
- **Now:** only the app shell, the 604 page JSON files (schema v2, ~3.44 MB) and the two small
  header fonts are precached → `617 entries / ~4.2 MB`. Page fonts are fetched on demand
  (`fontService.ensureFont`) and runtime-cached with `CacheFirst` (1 year), so each font
  downloads once, on first view, then works offline. The bytes are fetched with `fetch()`
  and registered as a `FontFace`, because Chromium's CSS font loader bypasses the service
  worker and failed offline even when the font was cached. `MushafSlider` warms ±1 fonts
  after the swipe settles; only visible pages (±1) load fonts eagerly.
- **Offline pack (option for the whole Mushaf):** a first-launch start screen (`OfflinePrep.vue`)
  offers **تحميل المصحف الآن** — 47 `QFB2` bundles of 13 pages (page JSON + font, ~49 MB total,
  generated into gitignored `public/font-bundles/` by `scripts/pack-resources.mjs`). The download
  stores all 604 parsed page records + font `ArrayBuffer`s in IndexedDB (`quran-mushaf-pack`),
  can be paused/resumed (stored bundles are skipped), and resumes after reload from partial state.
  Once complete, every page — including never-opened ones — reads solely from IndexedDB: **zero
  page/font network requests**, fully offline. **Skip** keeps the on-demand behavior above.
  Verified in real Firefox (prep 604/604, online unvisited pages 100/300 zero requests, offline
  reload pages 42/250/1, pause at 91/604 then resume, partial 591/604 only fetches `b21.bin`).
- **Remaining (only if the user skips the pack):** a page never opened needs its 78 KB font
  before it can render offline. A settings action to manage/clear the stored pack is not built
  yet; clearing is available via DevTools (IndexedDB).

---

## 🟠 Medium severity

### 1. Missing PWA icons
- **Evidence:** `vite.config.js` manifest references `pwa-192x192.png` and `pwa-512x512.png`; `includeAssets` references `apple-touch-icon.png`, `masked-icon.svg`. `public/` contains only `favicon.ico`.
- **Symptom:** Install prompt/icon broken or blank; manifest 404s.
- **Fix:** Add the 4 assets to `public/` (or generate with a PWA asset tool) and rebuild.
- **Effort:** S

### 4. Desktop page navigation off-by-one — ✅ Fixed (single-page view)
- **Was:** `quranStore.goToPage(page)` called `swiperEl.slideTo(page - 1)` while the ≥1200px
  desktop spread (`slidesPerView: 2`) needed a clamped `Math.min(TOTAL_PAGES - 2, page - 1)`
  target in `MushafSlider.goToPage`. Jumping from search/juz/bookmarks could land shifted by one.
- **Now:** the slider is single-page at every width (`slidesPerView: 1`, no breakpoint, no
  desktop offset); all navigation uses `slideTo(page - 1)` and jumping lands on the exact page.

### 5. Routing is dead
- **Evidence:** `src/layouts/default.vue` has no `<router-view>`. Child routes (`HomeView`, `SurahView`, `BookmarksView`) never mount.
- **Symptom:** URL changes do nothing meaningful; views are unreachable.
- **Fix:** Either (a) add `<router-view>` where content should render and move `MushafSlider` into `HomeView`, or (b) delete the unused routes/views and keep a single-screen app (simplest, matches current design).
- **Effort:** S (delete) / M (restructure)

### 6. Bookmarks cannot jump to the ayah page
- **Evidence:** `BookmarksList.goToBookmark` only calls `store.setSelectedAyahKey(...)`. The code comment acknowledges it.
- **Symptom:** Clicking a bookmark opens the modal but stays on the current page.
- **Fix:** Persist `page` on the bookmark (available from the ayah API/`data.data.page`) and call `goToPage(page)`; optionally scroll/flash the word.
- **Effort:** S–M

### 7. Side effect inside a computed — ✅ Fixed (M2)
- **Was:** `MushafPage.pageSurah` called `quranStore.setCurrentSurah(...)` from a computed, causing redundant `localStorage` writes.
- **Now:** the update happens in a `watch` and skips the write when the surah list is unchanged.

### 10. Settings UI missing; stored settings unused
- **Evidence:** `settings` stores `translation` and `fontSize`, but nothing reads them. There is no settings control in the UI (the old header gear was a no-op and was removed with the top bar; the rail has only the theme toggle).
- **Symptom:** Users can't change translation or font size; dead UI.
- **Fix:** Build a settings panel (translation picker, font size, theme, reciter) and wire values into `AyahModal` and `MushafPage` font sizing.
- **Effort:** M

### 11. No full-app tests, lint, or type checking
- **Evidence:** No full-app test runner, ESLint config, or TS. `package.json` now has
  `test:tasmee` (`scripts/test-tasmee.mjs`, 27 Node checks covering aligner cases, next-page
  detection across all 603 transitions, token vocab, streaming fbank vs offline, resampler
  block boundaries); browser flows (offline pack, tasmee start selection, page auto-advance,
  offline reload with fake/real audio) were verified via WebDriver scripts outside the repo.
- **Symptom:** Regressions outside tasmee pure logic are easy; refactors are risky.
- **Fix:** Add Vitest (or convert the Node self-checks) for pure logic + component tests, and
  ESLint + `eslint-plugin-vue`. Optionally migrate to TS incrementally.
- **Effort:** M

---

## 🟡 Low severity

### 8. Dead files with latent errors
- **Evidence:**
  - `AyahDisplay.vue` contains a stray `c` statement in `<script setup>` (would throw if mounted).
  - `MushafDisplay.vue` imports `Ayah.vue` but uses `<ayah-display>` (unresolved component).
  - `SideNav.vue`, `Ayah.vue`, `views/*`, `stores/counter.js`, `stores/bookmarks.js` are unused.
- **Fix:** Delete unused files, or fix them if you plan to reuse. Removing them shrinks the mental surface.
- **Effort:** S

### 9. Duplicate bookmark stores and unused deps
- **Evidence:** `quranStore.bookmarks` is used; `stores/bookmarks.js` is not. `pinia-plugin-persistedstate` is installed but unused. `quran-json` is a dependency and is no longer imported anywhere (removed from `MushafPage` in M2). Swiper `Mousewheel` imported while `:mousewheel="false"`.
- **Fix:** Remove the dead store, unused deps/imports, and the unused Swiper module.
- **Effort:** S

### 12. Swiper `virtual` configured but unused
- **Evidence:** `MushafSlider` passes `:virtual="virtualOptions"` but renders slides with `v-for="(page) in 604"`.
- **Symptom:** 604 slide DOM nodes exist (content gated by `v-if`), limiting the benefit.
- **Fix:** Implement true virtual slides (`v-swiper:virtual` / `swiper-slide-virtual`) or remove the virtual config to avoid confusion.
- **Effort:** M

### 13. Audio lacks progress/seek; refetches per ayah
- **Evidence:** `audioStore.playAyah` fetches `api.alquran.cloud/v1/ayah/{key}/{reciter}` for every ayah. No `timeupdate` handling or seek UI.
- **Fix:** Build the static CDN URL from the global ayah number (requires a mapping) or cache metadata; add a progress bar with `timeupdate`/`currentTime`.
- **Effort:** M

### 14. Hard-coded audio reciter in modal
- **Evidence:** `AyahModal` builds `audio` with `ar.alafasy` regardless of `audioStore.reciter`. (Field is unused because playback goes through the store, but it's misleading.)
- **Fix:** Remove the unused field or derive it from the selected reciter.
- **Effort:** S

### 15. Fragile word-hover highlight
- **Evidence:** `MushafPage.wordhovered` uses `document.getElementsByClassName(e.target.className)` and adds `.hoverd`. Class strings contain many tokens; matching by full className is brittle.
- **Fix:** Use a reactive `hoveredVerseKey` in the store/component and bind a class, or use `data-*` attributes.
- **Effort:** S

### 16. API query typo `chizb_number` (generator only)
- **Evidence:** `scripts/fetch-pages.mjs` includes `fields=...,chizb_number,...`.
- **Impact:** None today — `fields` only hints extra fields, and the generator reads hizb/rub
  from the standard response fields. The old `quranServices.getPage` copy was removed with the
  dead wrapper.
- **Fix:** Correct to `hizb_number` when the generator query is next touched.
- **Effort:** S

### 17. CORS workaround headers in page service — ✅ Fixed (wrapper removed)
- **Was:** the browser-side `getPage` sent browser-like headers + `referrer: 'https://quran.com/'`.
- **Now:** page data is generated offline by `scripts/fetch-pages.mjs` and committed; the dead
  wrapper was deleted, so the app never calls the CDN from the browser.

### 18. Accessibility gaps
- **Evidence:** Several icon-only buttons (audio stop, prev/next) lack `aria-label`; the rail buttons are labeled, but clickable `<span>` words aren't keyboard-focusable; modal has no focus trap/Escape handler.
- **Fix:** Add labels, `tabindex`/`role` or real buttons, focus trap, and `Esc` to close.
- **Effort:** M

### 19. Starter CSS leftovers may affect layout
- **Evidence:** `src/assets/main.css` sets `body { display: flex }` at ≥1024px, and `#app { height: auto }`, while the shell uses `h-screen`.
- **Fix:** Remove starter CSS not needed by the app; keep only Tailwind entry.
- **Effort:** S

### 20. Modal refetches on every open
- **Evidence:** `AyahModal.fetchAyahDetails` runs 3 network calls each time `selectedAyahKey` changes.
- **Fix:** Add an in-memory cache keyed by `verse_key` (or rely on the SW cache). Consider `Promise.all`.
- **Effort:** S

### 21. Tasmee verdicts are approximate
- **Evidence:** `tasmeeWorker.js` runs `quran-phoneme-zipformer` greedily (CTC argmax) and
  `aligner.js` does semi-global consonant-skeleton DP; any substituted/deleted consonant marks
  the whole word `err`. Real recitation tests showed omitted word-initial hamzat wasl `ء`
  (now tolerated for words starting with `ٱ`) and occasional consonant confusions (e.g. `ض`↔`د`).
  Camera/mic quality, madd length, and tajweed are not graded. Auto page turn
  (`detectNextPage`) normally confirms the next page's opening word (first-word probe padded
  to ≥6 consonants) after the current page reference and falls back to 16/64-consonant probes
  when that word is noisy; recognition noise can delay the turn by a few words, miss the
  transition until the stop flush, or shift the observed slice boundary by a character or two. First tasmee use downloads
  ~83 MB model + ORT (`tasmee-model` cache), uses CPU/WASM inference in a worker, and the UI
  explicitly says results can be wrong and do not replace a teacher.
- **Symptom:** Valid recitation can be marked `err`; results are a learning aid only.
- **Fix/next:** collect real recitation samples and tune alignment tolerances (or add soft
  warnings for near-matches), expose model/cache management in settings, keep the teacher
  disclaimer prominent. Do not present verdicts as final grading.
- **Effort:** M–L

---

## Roadmap

### Phase 0 — Stabilize (quick wins, ~1 day)
- [ ] Add PWA icons (#1)
- [x] Unify page navigation; fix desktop off-by-one (#4)
- [ ] Remove dead files, stores, imports, deps (#8, #9, #15 partial)
- [ ] Fix `chizb_number` typo (#16)
- [ ] Remove starter CSS leftovers (#19)

### Phase 1 — Offline & performance (~2–4 days)
- [x] Precache local page JSON for offline reading (#2)
- [x] Shrink precache / lazy-load fonts (#3)
- [x] One-time offline pack: 47 font/page bundles → IndexedDB, progress/pause/resume/skip (#3)
- [ ] Implement true Swiper virtualization or drop the config (#12)
- [ ] Cache ayah details in the modal (#20)

### Phase 2 — UX & correctness (~1 week)
- [ ] Persist bookmark page and jump to it (#6)
- [x] Move computed side effects into watchers (#7)
- [ ] Settings panel: translation, font size, theme, reciter (#10)
- [ ] Audio progress bar + seek (#13)
- [ ] Accessibility pass (#18)
- [ ] Improve tasmee alignment tolerance + model/cache settings (#21)

### Phase 3 — Sustainability (~ongoing)
- [ ] Add Vitest + ESLint (#11)
- [ ] Extend tests to browser E2E for offline pack + tasmee
- [ ] Decide routing: delete or restructure (#5)
- [ ] Generate `chapters`/`FPCH`/`JUZ` from `quran-json` to prevent drift
- [x] Document data update procedure ([PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md))
- [x] Tasmee local ONNX pipeline + schema v2 page data + model license/credits (#21 docs)

---

## How to use this register

1. Pick an item by severity or roadmap phase.
2. Read the linked section, confirm the evidence still applies.
3. Implement the fix and update [STATUS.md](./STATUS.md).
4. Move the item to a "Done" list or delete it here.
