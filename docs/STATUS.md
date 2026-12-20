# Project Status

> Snapshot of health, features, and metrics. **Last analyzed: 2026-12-20.**
> Update this file whenever behavior or priorities change.

---

## 1. Health dashboard

| Check | Result | Evidence |
|-------|--------|----------|
| Production build | ✅ Pass | `npm run build` → `✓ 109 modules transformed`, ~4–7 s (+ <1 s pack step / reuse) |
| Bundle size | ✅ Reasonable | JS 300.47 kB (101.01 kB gzip), CSS 44.83 kB (10.40 kB gzip) |
| Dev server | ✅ Expected to run | `npm run dev` (predev packs bundles) — not re-verified this session |
| Unit tests | ❌ None | No test runner configured (browser flows verified via WebDriver) |
| Lint | ❌ None | No ESLint configured |
| Type checking | ❌ None | Plain JS + `jsconfig.json` aliases only |
| Formatting | ✅ Prettier | `npm run format` |
| PWA generation | ⚠️ Builds with gaps | SW precache 615 entries (~1.80 MB); icons missing; offline pack fetched on demand |
| Git working tree | ✅ Clean | No uncommitted changes after offline-pack commit |

> **Build note:** the first build failed on Linux because `node_modules` contained the **Windows** Rollup binary (`rollup-win32-x64-msvc`). Installing `@rollup/rollup-linux-x64-gnu@4.44.0` (no tracked-file change) fixed it. See [DEV_GUIDE.md](./DEV_GUIDE.md#5-debugging-tips).

---

## 2. Feature matrix

| Feature | Status | Where | Notes |
|---------|--------|-------|-------|
| Render 604-page Mushaf | ✅ Working | `MushafSlider`, `MushafPage` | Precomputed lines from local JSON; per-page fonts |
| RTL page swiping | ✅ Working | `MushafSlider` | Swiper `rtl: true` |
| Desktop 2-page spread | ✅ Working | `MushafSlider` breakpoint `1200` | Navigation from other components can land off-by-one (see ISSUES) |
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
| App shell | ✅ Working | `layouts/default.vue` | No top bar: slim right icon rail + collapsible sidebar (suwar/juz/bookmarks/search) + full-height Mushaf; mobile overlay |
| Dark mode | ✅ Working | `ThemeToggle` + `index.html` | No flash on load; toggle at bottom of the rail |
| Settings (font size / translation) | ⚠️ Partial | `quranStore.settings` | Stored but no UI controls consume `fontSize`/`translation`; the old no-op gear button was removed with the top bar |
| PWA install | ⚠️ Partial | `vite.config.js` | Manifest icons missing |
| Offline pack prep screen | ✅ Working | `OfflinePrep.vue` + `offlinePackService` | First launch offers download of 47 bundles (~46.7 MB) into IndexedDB; progress, pause/resume, partial-pack resume, skip; after prep zero page/font network requests |
| Offline reading | ✅ Working | Offline pack / SW precache + runtime font cache | Prepared: all 604 pages + fonts from IndexedDB offline. Skipped: page text/app shell precached, each page font cached on first view |
| Routing to views | ❌ Dead | `default.vue` | No `<router-view>` for children |
| Keyboard navigation | ⚠️ Swiper Keyboard module enabled | `MushafSlider` | Arrow keys may work; not documented/tested |
| Accessibility | ❌ Weak | Many components | Icon-only buttons lack labels; clickable spans not focusable; no focus trap in modal |

---

## 3. Code metrics

| Metric | Value |
|--------|-------|
| Source files (`.vue/.js/.css`) | **37** |
| Total source lines | **6,479** |
| Largest logic file | `src/services/offlinePackService.js` (465) |
| Largest data file | `src/utils/Hizb.js` (1,455) |
| Components | 16 (≈11 active, 4 legacy) |
| Stores | 4 (2 active, 2 legacy) |
| Views | 3 (all stubs) |
| External API hosts | 2 runtime (`alquran.cloud`, `islamic.network`) + `qurancdn` (build-time) + 1 texture host |
| Public font files | 604 page fonts + 6 extras (~49 MB); packed at build into 47 bundles (~46.7 MB, gitignored) |
| Generated page files | 604 JSON (~965 KB raw / ~335 KB gzip) |
| Offline pack (IndexedDB) | 604 page records + 604 font buffers (~46.7 MB when complete) |
| Precache entries (build) | 615 (~1.80 MB) |

### Source line breakdown (top files)

| File | Lines |
|------|------:|
| `src/utils/Hizb.js` | 1,455 |
| `src/chapters.js` | 1,031 |
| `src/services/offlinePackService.js` | 465 |
| `src/components/OfflinePrep.vue` | 368 |
| `src/components/AyahModal.vue` | 348 |
| `src/components/MushafPage.vue` | 354 |
| `src/components/AudioPlayer.vue` | 292 |
| `src/layouts/default.vue` | 263 |
| `src/components/MushafSlider.vue` | 191 |
| `src/services/fontService.js` | 181 |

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

---

## 5. Risk summary

| Risk | Severity | Link |
|------|----------|------|
| Skipped prep: unread pages need one font fetch (78 KB) before offline use | Low | [ISSUES #3](./ISSUES.md#3-precache-size) |
| Desktop page-jump off-by-one | Medium | [ISSUES #4](./ISSUES.md#4-desktop-page-navigation-off-by-one) |
| Missing PWA icons | Medium | [ISSUES #1](./ISSUES.md#1-missing-pwa-icons) |
| Dead routes / views | Medium | [ISSUES #5](./ISSUES.md#5-routing-is-dead) |
| Bookmark cannot jump to page | Medium | [ISSUES #6](./ISSUES.md#6-bookmarks-cannot-jump-to-the-ayah-page) |
| No tests / lint / types | Medium (long-term) | [ISSUES #11](./ISSUES.md#11-no-tests-lint-or-type-checking) |
| Dead files with latent errors | Low | [ISSUES #8](./ISSUES.md#8-dead-files-with-latent-errors) |

---

## 6. Bottom line

The **core reading experience is solid and the build is healthy**. The one-time offline pack now
lets a reader download all 47 font/page bundles once into IndexedDB and then read every page
(including never-opened ones) fully offline with zero network requests; pause/resume, partial
resume and skip-to-on-demand were verified in Firefox. The main work ahead is:
1. Fix navigation consistency (desktop page jumps, bookmark jumps).
2. Remove dead code and consolidate stores.
3. Add tests/lint and a settings UI (including a way to re-open/clear the offline pack).

See the prioritized plan in [ISSUES.md](./ISSUES.md#roadmap).
