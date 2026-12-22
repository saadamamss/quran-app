# Developer Guide

> Practical guide to running, changing, and debugging the app. Read [ARCHITECTURE.md](./ARCHITECTURE.md) first for the mental model.

---

## 1. Prerequisites

| Tool | Version used |
|------|--------------|
| Node.js | v24.15.0 (any modern LTS should work) |
| npm | 11.12.1 |
| OS | Linux (project was originally set up on Windows — see troubleshooting) |

No backend, database, or API keys are required. The app calls public Quran APIs directly.

---

## 2. Install & run

```bash
npm install          # install dependencies
npm run dev          # start Vite dev server (http://localhost:5173)
npm run build        # production build → dist/
npm run preview      # preview the production build
npm run format       # Prettier over src/
npm run data:fetch   # (re)generate public/data/pages/*.json from quran.com (v1 layout)
npm run data:augment # merge tasmee reference → schema v2 page JSON + manifest
npm run data:validate # validate the generated page dataset (schema v2 + tasmee)
npm run test:tasmee  # Node self-checks for tasmee alignment/fbank/resampler
```

### Important: cross-platform `node_modules`

`node_modules` is **not portable across operating systems**. If you copied this folder from Windows to Linux (or vice versa), the build will fail with:

```
Error: Cannot find module @rollup/rollup-linux-x64-gnu
```

Fix (choose one):

```bash
# A) clean reinstall (recommended)
rm -rf node_modules package-lock.json
npm install

# B) install just the missing native binary for this OS
npm install --no-save @rollup/rollup-linux-x64-gnu@4.44.0
```

> This session used option B; `package.json`/`package-lock.json` were not modified. The build then passed.

---

## 3. Conventions

| Topic | Rule |
|-------|------|
| Formatting | Prettier: **no semicolons**, **single quotes**, **print width 100** |
| Components | Vue 3 `<script setup>`, Composition API |
| Imports | Use the `@/` alias for `src/` (e.g. `@/stores/quranStore`) |
| Direction | App is **RTL** (`dir="rtl"` on `<html>`); Arabic text is hard-coded |
| Styling | Tailwind utilities first; scoped `<style>` for special cases |
| State | Pinia options API (`state`/`actions`), manual `localStorage` persistence |
| Naming | Components PascalCase; utility data modules PascalCase (`FPCH.js`, `JUZ.js`) |

> There is no ESLint/TypeScript yet, so match the surrounding style manually.

---

## 4. Recipes (where to change what)

### Add a reciter
1. Add `{ id: 'ar.xxx', name: '...' }` to `audioStore.reciters` in `src/stores/audioStore.js`.
2. Ensure the ID is valid for `https://api.alquran.cloud/v1/ayah/{key}/{reciter}`.
3. It appears automatically in `AudioPlayer`'s reciter dropdown.

### Change the default translation
- The modal hard-codes `en.sahih` in `AyahModal.vue` (`fetchAyahDetails`).
- To make it configurable: read `quranStore.settings.translation` and pass it into the URL. (See [ISSUES #10](./ISSUES.md#10-settings-ui-missing-stored-settings-unused).)

### Change the default theme / initial page
- Theme default: `settings.theme` in `quranStore.js` state.
- Initial page: `currentPage` in `quranStore.js` state (default `1`).
- Remember `index.html` also reads the persisted theme key for no-flash boot.

### Adjust page font size
- `MushafPage.vue` `<style scoped>`: `.mushaf-page { font-size: clamp(16px, 2.8vh, 24px) }` and a `max-width: 640px` override. The `settings.fontSize` value is currently unused — wire it here if you add a control.

### Add a page marker (hizb/rub)
- Data lives in `src/utils/Hizb.js` (`hizpdata`, `pageshashizbnumber`).
- Rendering logic: `MushafPage.vue` → `hizbNumber`, `rub_el_hizb`, `rubHizbText`, `hizbLocation`.

### Add a route/view (currently non-functional)
1. `default.vue` has **no `<router-view>`**. Add one where the content should render.
2. Move `<MushafSlider />` into `HomeView.vue` (or keep it in the layout and render child views elsewhere).
3. Otherwise, prefer deleting unused routes/views to reduce confusion.

### Update Quran metadata
- `src/chapters.js` (114 entries), `src/utils/FPCH.js` (114), `src/utils/JUZ.js` (30).
- These are hand-maintained. A safer long-term approach is generating them from the installed `quran-json` package.

### Update tasmee reference / alignment
1. Reference tokens live in `scripts/data/tasmee-verses.json` (keyed by verse: `w` words, `t` base64 token ids, `b` bounds; optional legacy `m` indices are unused by the runtime).
2. Token vocabulary/skeleton normalizer: `src/services/tasmee/tokenTable.js` and `skeleton.js` (must match `public/models/tokens.txt`).
3. Run `npm run data:augment` to rewrite page `tasmee` fields + manifest, then `npm run data:validate`.
4. Run `npm run test:tasmee` for aligner/fbank/resampler checks.
5. Alignment/scoring logic lives in `src/services/tasmee/aligner.js` (semi-global DP; word verdicts; `detectNextPage` auto page-turn probe); store auto-advance lives in `tasmeeStore.js`; UI mapping/gating lives in `MushafPage.vue`.
6. If the model/I/O changes, update `public/models/model-io.json` and the bundled `src/services/tasmee/modelIo.json`, bump model files, and clear Cache Storage `tasmee-model` in the browser.

---

## 5. Debugging tips

| Symptom | Likely cause | What to check |
|---------|--------------|---------------|
| Page stuck on "رسم الآيات" spinner | Local page JSON failed to load | Network tab (`/data/pages/{N}.json`); `MushafPage.error`; SW cache |
| Wrong Arabic glyph widths | Page font not loaded | `<style id="font-p{N}">` in `<head>`; `/fonts/p{N}.woff2` 200 |
| Blank/misplaced line | Bad generated data | `public/data/pages/{N}.json`; re-run `npm run data:validate` |
| Word click doesn't open modal | `selectedAyahKey` not set / modal hidden | `quranStore.selectedAyahKey`; `AyahModal` `v-if` |
| Audio won't start | Autoplay policy / API failure | Console; `audioStore.loading`; `data.data.audio` |
| Audio plays wrong reciter | Reciter id invalid | `audioStore.reciter`; API response |
| Theme flashes on load | Persisted key mismatch | `index.html` reads `quran_app_data_v2` |
| PWA won't install | Missing icons | `public/pwa-*.png`, manifest |
| Offline page fails | Page API not cached | `vite.config.js` runtimeCaching ([ISSUES #2](./ISSUES.md#2-offline-reading-broken-for-uncached-pages)) |
| Tasmee mic error / no listening | Gesture/mic permission or AudioContext rate | `tasmeeStore.error`; `startAudioCapture` (16 kHz worklet or device-rate resample); local `/tasmee/worklet.js`; Firefox needs blob URLs for ORT, already handled |
| Tasmee stuck loading model | Model/ORT fetch failed or cache mismatch | DevTools Network/Cache Storage `tasmee-model`; `/models/quran_phoneme_zipformer.onnx`, `/models/ort/*`; worker `sid` guard |
| Tasmee false errors | Approximate model/alignment | Compare observed tokens with `tasmee` reference; word-initial hamzat wasl `ء` is tolerated; document as learning aid |
| Tasmee page does not auto-advance | Opening word not matched yet / noisy audio / probe not reached | Detector waits until the live alignment reaches the current page's last word (`reachedLastWord`), then matches the next page's opening-word probe (first word padded to ≥6 consonants, fallback 16/64 consonants; ratio ≥ 0.72) after the current page reference; verify `nextRef` loaded and inspect `detectNextPage` output; recitation continues and finish flush retries detection |
| Tasmee UI words not masked | Page JSON missing `tasmee`/schema v2 | Check `pageData.tasmee`, `pageVerseOrder`, `glyphWordMap`; re-run `npm run data:augment` + rebuild bundles |
| Build fails on rollup binary | Cross-platform node_modules | Section 2 above |

### Inspecting persisted state
Open DevTools → Application → Local Storage:
- `quran_app_data_v2` → reader state
- `quran_audio_data_v2` → audio prefs
- `quran-bookmarks` → legacy (unused)

| Mechanism | Key / `CacheName` | Value |
|-----------|--------------------|-------|
| Offline pack (`quran-mushaf-pack`) | IDB stores `pages`, `fonts`, `meta` | 604 parsed schema v2 pages, 604 font ArrayBuffers, `meta.version = 2` |
| Runtime SW caches | `mushaf-page-fonts`, `tasmee-model`, `quran-api-cache`, `quran-audio-cache` | on-demand fonts, ~83 MB tasmee ONNX+ORT, API metadata, audio |
| Precache | Workbox precache | 617 entries / ~4.2 MB (app shell + schema v2 page JSON + worklet) |

To reset the prep screen: delete IndexedDB `quran-mushaf-pack` and reload. To reset tasmee
model download: delete Cache Storage `tasmee-model` and reload.

### Inspecting the service worker
DevTools → Application → Service Workers / Cache Storage. Note `mushaf-page-fonts` (skip-mode
on-demand fonts), `tasmee-model` (worker + SW cached ONNX/ORT), `quran-api-cache`,
`quran-audio-cache`; precache is 617 entries / ~4.2 MB. `/font-bundles/*.bin` are not
SW-cached: the prep screen fetches them once and stores the contents in IndexedDB.

---

## 6. Manual test checklist

Use this before shipping a change:

- [ ] App loads at `/` with the last-read page restored (prepared pack opens directly after a brief "جارٍ فتح المصحف…").
- [ ] Fresh profile: prep screen appears; **تحميل المصحف الآن** shows progress (bundle/page/MB), can pause (shows "تم حفظ X من 604 صفحة") and **متابعة التحميل** resumes; IndexedDB `quran-mushaf-pack` ends with 604 pages + 604 fonts.
- [ ] Reload while partially downloaded: start screen shows stored count and resumes only missing bundles.
- [ ] **تخطي والمتابعة الآن**: app opens, pages load with per-page font/JSON requests, IndexedDB stays empty (0/0).
- [ ] Swipe/arrow to next/previous page; page number updates in header.
- [ ] On desktop and mobile, one full-bleed page shows (no padding/rounded frame); navigation from Surah/Juz lands on the exact page.
- [ ] Surah list → jumps to correct start page.
- [ ] Juz list → jumps to correct start page.
- [ ] Page header shows juz + surah; basmalah/surah headers appear correctly.
- [ ] Click a word → modal opens with Arabic, translation, tafsir.
- [ ] Modal play/pause works; continuous mode advances to next ayah and flips page.
- [ ] Reciter change persists after reload.
- [ ] Add/remove bookmark; list updates.
- [ ] Bookmark click behavior is as expected (currently opens modal only).
- [ ] Search ≥3 chars returns results; clicking navigates.
- [ ] Dark mode toggles and survives reload with no flash.
- [ ] Clicking the main reader toggles the floating top bar; sidebar button opens overlay; **تسميع** button enters tasmee mode.
- [ ] On tasmee page: words masked (ayah-number glyphs visible), audio player hidden, sidebar shows locked notice, word clicks/swipes disabled; bottom dock shows the **ابدأ من** verse select + **تحديد كلمة** picker and **بدء التسميع**.
- [ ] Start position: on a multi-surah page (e.g. 587: surah 82 end + surah 83 start), choosing `سورة المطففين · ١` or tapping its first word with **تحديد كلمة** leaves earlier words visible and masks only from the chosen word onward; the chosen word has an outline marker. After starting, the selector/button are disabled (**البداية مثبتة**) and **إعادة المحاولة** keeps that start; exit/re-enter to pick another.
- [ ] Start tasmee with a microphone: model loads/compiles (first run downloads ~83 MB into Cache Storage `tasmee-model`), phase reaches **يستمع الآن**; reciting reveals words progressively with green/red styling; **إيقاف والمراجعة** ends in review with untouched words muted; **إعادة المحاولة** restarts; exit restores normal reader.
- [ ] Auto page turn: while listening on a page, recite through its end and start the next page's opening ayah (with or without the displayed basmalah); the reader turns to the next page as soon as the opening word is recognized, keeps listening, masks/reveals the new page's words from the start, and the same locked start page/word is restored on **إعادة المحاولة**.
- [ ] Info popover shows model credit, no-profit license, local/privacy note, and teacher disclaimer.
- [ ] Page 27 tasmee (merged-glyph `2:181`): all mapped words mask (130 displayed words / 125 mapped; 14 glyphs in `2:181`) with no errors.
- [ ] Offline tasmee: after one tasmee session, kill preview server, reload, enter tasmee and start → reaches listening using cached model/ORT; Network shows no external requests.
- [ ] `npm run test:tasmee` passes (27 checks); `npm run data:validate` passes; `npm run build` passes; `dist/` generated (including `dist/font-bundles/` with 47 `.bin` files).
- [ ] After prep, turn off network (or kill preview) and reload: unvisited pages (e.g. 42, 250) render with correct fonts and **zero** requests to `/fonts/`, `/data/pages/` or `/font-bundles/` in the Network panel.
- [ ] Skip mode offline: previously visited pages render; a never-opened page shows the font retry message.

---

## 7. Build & deployment

- Build output: `dist/` (gitignored). `predev`/`prebuild` run `scripts/pack-resources.mjs`, which generates `public/font-bundles/b1.bin … b47.bin` (~49 MB, gitignored) and reuses bundles newer than their page font/JSON sources; Vite copies them into `dist/font-bundles/`.
- If you change the page dataset or font files, `PACK_VERSION` in `offlinePackService.js` / `BUNDLE_FORMAT_VERSION` in `pack-resources.mjs` should be bumped when the format or bundled data changes; stored IndexedDB packs with an older version are cleared automatically.
- Deploy target: Vercel (`quran-app-inky.vercel.app` per README).
- `createWebHistory` requires SPA fallback rewrites on the host (serve `index.html` for unknown paths). Vercel usually handles this automatically for Vite SPAs; verify if adding real routes.
- PWA assets must exist in `public/` for a proper install.

---

## 8. Git notes

- Current branch: `tasmee` (also `preloaded`, `page-data`, `main`, `master`; `origin/tasmee`, `origin/preloaded`, `origin/page-data`).
- Recent history: init → UX improvements → player → readers → offline pack → full-bleed reader → tasmee (schema v2 pages + local ONNX pipeline).
- Commit style is short lowercase phrases (e.g. `make player`, `ux improve 1`).
- Working tree was clean at analysis time.

---

## 9. Suggested first contributions

If you're new and want to help, these are high-value and low-risk:

1. **Add PWA icons** → fixes install. ([ISSUES #1](./ISSUES.md#1-missing-pwa-icons))
2. **Unify `goToPage`** → ✅ Done with the single-page view (ISSUES #4).
3. **Delete dead files** (`SideNav`, `MushafDisplay`, `Ayah`, `AyahDisplay`, `views/*`, `counter.js`, `bookmarks.js`) and unused imports/deps. ([ISSUES #8](./ISSUES.md#8-dead-files-with-latent-errors), [#9](./ISSUES.md#9-duplicate-bookmark-stores-and-unused-deps))
4. **Runtime-cache the page API** → real offline support. ([ISSUES #2](./ISSUES.md#2-offline-reading-broken-for-uncached-pages))
5. **Add Vitest** for the pure logic (next/prev ayah, line grouping, juz lookup). ([ISSUES #11](./ISSUES.md#11-no-tests-lint-or-type-checking))

---

## 10. Environment notes from this analysis

- Analyzed on **Linux**, Node **v24.15.0**, npm **11.12.1**.
- `node_modules` initially contained a **Windows** Rollup binary; the Linux binary was installed to verify the build.
- Production build verified: `117 modules transformed`, JS ~340 kB (~115 kB gzip) / CSS ~50 kB (~11 kB gzip), worker `tasmeeWorker-*.js` ~64 kB, PWA precache 617 entries (~4.3 MB), 47 generated font/page bundles (~49 MB), `npm run test:tasmee` 27/27, `npm run data:validate` valid.
