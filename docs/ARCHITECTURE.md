# Architecture

> How the app is wired end-to-end. Companion to [FILES.md](./FILES.md) (per-file) and [API_AND_DATA.md](./API_AND_DATA.md) (data).

---

## 1. High-level map

```mermaid
flowchart TD
    A[index.html] --> B[src/main.js]
    B --> C[App.vue]
    C --> P{offline pack ready?}
    P -- checking / no --> Q[OfflinePrep.vue start screen]
    Q -- download 47 bundles --> R[(IndexedDB: quran-mushaf-pack)]
    Q -- skip / finished --> D[router-view]
    P -- yes --> D
    D --> E[layouts/default.vue]
    E --> F[icon rail + collapsible sidebar]
    E --> G[MushafSlider.vue]
    G --> H["MushafPage.vue × 604 (virtual)"]
    H --> I[localPageService]
    H --> FS[fontService]
    I --> R
    I -. fallback .-> J[(public/data/pages/N.json)]
    FS --> R
    FS -. fallback .-> FT[(public/fonts/pN.woff2 via SW cache)]
    C --> K[AyahModal.vue]
    C --> L[AudioPlayer.vue - hidden while tasmee]
    C --> TD[TasmeeDock.vue]
    TD --> TS[Pinia: tasmeeStore]
    TS --> TW[tasmeeWorker.js - ONNX WASM, cached model]
    TS --> CAP[audioCapture.js + worklet.js]
    TS --> AL[aligner.js]
    H --> TS
    K --> M[(alquran.cloud API)]
    L --> M
    G <--> N[(Pinia: quranStore)]
    H <--> N
    L <--> O[(Pinia: audioStore)]
    K <--> N
    K <--> O
```

Key idea: **`App.vue` gates the app on the one-time offline pack** (`OfflinePrep.vue`), and is the only place global overlays mount (`AyahModal`, `AudioPlayer`), so they persist across page swipes.

---

## 2. Boot sequence

1. **`index.html`** runs an inline script *before* Vue mounts: reads `localStorage["quran_app_data_v2"]`, and if `settings.theme === "dark"` adds `.dark` to `<html>` (prevents theme flash). It also declares global `@font-face`s (`surah-name`, `othmani`, `thuluth`).
2. **`src/main.js`** creates the app, installs Pinia and the router, mounts `#app`.
3. **`src/App.vue`** refuses to mount the reader until the offline pack has been checked.
   `OfflinePrep.vue` calls `offlinePackService.getStatus()` (IndexedDB):
   - **ready** (all 604 pages + fonts stored) → emits `done` immediately; the app mounts and every
     page reads from IndexedDB with **zero network requests**;
   - **not ready** → shows the Arabic start/prep screen with **تحميل المصحف الآن** (download 47
     bundles, ~49 MB), **إيقاف مؤقت**, resumable progress, and **تخطي والمتابعة الآن** (skip and
     use on-demand font fetching). On mount it re-applies the persisted theme class (idempotent).
4. **Router** matches `/` → `layouts/default.vue` (the shell). `<router-view />`, `<AyahModal />`
   and `<AudioPlayer />` only render once `appReady` is true.
5. **`layouts/default.vue`** uses a full-bleed reader shell: the Mushaf fills the viewport
   edge-to-edge with no top bar at rest. Clicking the main area toggles a **floating top bar**
   (hidden by default) with the brand, sidebar toggle, **تسميع** (tasmee) mic toggle, and
   `<ThemeToggle />`. The **sidebar** is an overlay panel (opened from the top bar; dim backdrop
   on mobile) containing `<SearchBar />` and Suwar / Juz / Bookmarks tabs. While tasmee is
   active the sidebar shows a locked notice instead of tabs and the top bar closes; reading
   controls/click-to-navigate are locked to the tasmee page. `<MushafSlider />` fills the
   remaining height edge-to-edge (no padding or rounded card), showing one page at a time.

> ⚠️ **Routing reality:** `default.vue` contains **no `<router-view>`**, so its child routes (`HomeView`, `SurahView`, `BookmarksView`) are never rendered. The app is effectively a single-screen Mushaf reader. See [ISSUES.md](./ISSUES.md#5-routing-is-dead).

---

## 3. The rendering pipeline (core of the app)

This is the most important part to understand.

### 3.1 Slider → pages

`MushafSlider.vue`

- Renders a `Swiper` with **604 slides** (`v-for="(page, index) in 604"`).
- Single-page view at every viewport size (`slidesPerView: 1`, `slidesPerGroup: 1`, `spaceBetween: 0`); the Mushaf fills the main area edge-to-edge (no outer padding or rounded card).
- `rtl: true` so swiping mirrors Arabic reading order.
- Registers the Swiper instance in `quranStore` via `store.setSwiper()`.
- On `slide-change`, writes `store.setCurrentPage(activeIndex + 1)`.
- `isActive(page)` decides which pages are allowed to render content:
  `currentPage - 1 … currentPage + 1` (visible page plus one preloaded neighbour each side).
  Every active page loads a ~78 KB glyph font, but only the current page is visible.
- The `Virtual` module is *imported and passed to Swiper*, but slides are still produced by `v-for`, so virtualization is **not actually active**. Rendering is limited only by `MushafPage`'s `v-if="isActive || isPreloaded"`.

### 3.2 Page → precomputed lines

`MushafPage.vue` (props: `pageNumber`, `active`)

```mermaid
sequenceDiagram
    participant S as MushafSlider
    participant P as MushafPage
    participant I as offlinePackService (IndexedDB)
    participant L as localPageService
    participant D as /data/pages/N.json
    participant F as fontService
    participant St as quranStore

    S->>P: :page-number, :active=true
    par page JSON
        P->>L: loadPage(N)
        L->>I: getPage(N)
        opt not in offline pack
            L->>D: GET (memoized + SW precache)
        end
        D-->>L: { page, juz, surahs, lines: [...] }
    and page font
        P->>F: ensureFont(N)
        F->>I: getFont(N)
        opt not in offline pack
            F->>F: fetch /fonts/p{N}.woff2 (SW CacheFirst)
        end
        F->>F: new FontFace(bytes).load() + document.fonts.add
    end
    L-->>P: pageData
    F-->>P: font ready
    P->>St: setPageFirstVerseKey(N, pageData.firstVerse)
    P-->>S: render pageData.lines with p{N} font
```

**Step-by-step:**

1. **Font loading** — `fontService.ensureFont(N)` first tries `offlinePackService.getFont(N)`
   (IndexedDB). If absent (prep skipped / not finished) it fetches `/fonts/p{N}.woff2` with the
   page's own `fetch()` so the request goes through the service worker's `CacheFirst` rule, builds a
   `FontFace` from the bytes, awaits `face.load()`, and adds it to `document.fonts`. It also injects
   a single rule, `.p{N}-v1 { font-family: 'p{N}-v1' }`, for the page container.
   Fetching the bytes with `fetch()` + `FontFace` is deliberate: Chromium's CSS font loader does
   **not** reliably route font requests through the service worker — the request bypasses the SW
   cache and fails offline with `net::ERR_FAILED` even when the font is cached. With the offline
   pack, the font never touches the network at all.
   **The page is not painted until `ensureFont` resolves**: the glyphs are private-use
   codepoints, so rendering with a fallback font would show garbage symbols instead of Arabic.
   The page container gets classes `page_{N} p{N}-v1`.
2. **Load** — `localPageService.loadPage(N)` first tries `offlinePackService.getPage(N)`
   (IndexedDB), then falls back to fetching `/data/pages/N.json`. Results are cached in memory and
   concurrent requests are deduped. No network API call is needed for text.
3. **Store first verse** — `quranStore.setPageFirstVerseKey(N, pageData.firstVerse)` powers the "listen to page" button.
4. **Render** — `pageData.lines` is already ordered and typed (`words` / `basmalah` / `surah`),
   with per-line `center` flags. No runtime grouping or gap-filling.
5. **Words** — each word is a `<span>` with classes `word verse_{key}`; clicking sets
   `quranStore.selectedAyahKey`, which opens `AyahModal`. Highlighting is driven by
   `audioStore.currentAyahKey` (green glow) and `quranStore.selectedAyahKey` (amber underline).
   In tasmee mode word clicks, hover highlights, audio highlighting, and swiper touch/keyboard
   navigation are gated off; words are masked/unmasked with verdict classes instead (see 3.4).
6. **Hizb marker** — `pageData.hizbLine` / `pageData.hizbLabel` / `pageData.hizb` drive the marker.
7. **Paper texture** — `.paper-texture` is a local CSS radial-gradient pattern (no external
   image request; the old transparenttextures PNG was removed).

**Font economics:** 604 page fonts × ~78 KB ≈ **46 MB**. They are *not* precached by the service
worker. There are two ways they reach the reader:

- **Offline pack (one-time prep screen, default ask at first launch):** `scripts/pack-resources.mjs`
  packs 13 pages per bundle — page JSON (schema v2 + tasmee tokens) + font bytes — into
  **47 `QFB2` bundles** (`b1.bin … b47.bin`, ~49 MB total, generated into gitignored
  `public/font-bundles/` on `predev`/`prebuild`).
  `offlinePackService.downloadPack()` downloads the missing bundles (2 concurrent, retries,
  abortable), verifies every bundle, and stores each page's parsed JSON in the IDB `pages` store
  and font `ArrayBuffer` in `fonts` (one atomic transaction per bundle; resume skips stored
  bundles). `meta.version` guards against stale data after a format/data change. After the pack
  completes, all 604 pages come from IndexedDB — unvisited pages included, fully offline, with zero
  page/font network requests.
- **Skip / on-demand:** each font is fetched on first view of its page and runtime-cached by the
  service worker (`CacheFirst`, 1 year). `MushafSlider` warms the next/previous page fonts after
  the swipe settles (±1), and only visible pages (±1) load fonts eagerly — a wide-screen view costs
  ~3 fonts (~230 KB), not 7. Skipping keeps page requests on demand; a never-opened page needs its
  font download before it can render offline.

`public/data/pages/*.json` stays the committed source dataset; bundles are derived and never
committed. See [PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md#fonts-m4--offline-pack).

Generation rules and schema: [PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md).

### 3.3 Data shape (lean page, schema v2)

```jsonc
{
  "schemaVersion": 2,
  "page": 42,
  "juz": 3,
  "hizb": 5,
  "rub": 17,
  "surahs": [2],
  "firstVerse": "2:253",
  "hizbLine": 1,
  "hizbLabel": "الحزب",
  "lines": [
    { "type": "words", "runs": [["2:253", ["ﭑ ﭒ", "ﭓ", "ﭔ"]]] },
    { "type": "basmalah" },
    { "type": "surah", "chapter": 3 }
  ],
  "tasmee": {
    "2:253": {
      "words": ["تِلْكَ", "ٱلرُّسُلُ", "..."],
      "tokens": "<base64 uint8 reference phoneme token ids>",
      "bounds": [0, 4, 9, "..."],
      "gmap": [1, 1, 2, "..."] // only on 2:181, 8:6, 13:37, 37:130
    }
  }
}
```

`runs` are `[verseKey, [glyphText, …]]`; `glyphText` is the page-font text from the source
API's `word.text`. `tasmee` is additive per-verse recitation-reference data (normal Arabic
words, token stream, per-word bounds, optional merged-glyph map). Some existing page files also
contain a legacy `mut` field and manifest mut counts; the runtime does not read them. Full
schema notes: [PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md).

### 3.4 Tasmee (recitation verification / تسميع)

Toggled from the floating top bar **تسميع** button (or ended with the close button on the
bottom `TasmeeDock`). All inference runs locally; no audio leaves the device.

```mermaid
sequenceDiagram
    participant U as User
    participant D as TasmeeDock
    participant TS as tasmeeStore
    participant MP as MushafPage
    participant AC as audioCapture + worklet
    participant W as tasmeeWorker (ONNX WASM)
    participant AL as aligner

    U->>TS: toggle() on current page
    TS->>TS: loadPage(page) -> buildPageReference(tasmee)
    MP->>MP: mask all mapped words (tasmee-masked)
    U->>D: بدء التسميع (start)
    TS->>W: init {sid, modelUrl, wasmBase}
    W->>W: fetch ONNX + ORT .mjs/.wasm via Cache API 'tasmee-model'
    W-->>TS: model-loading/progress/compiling/ready
    TS->>AC: startAudioCapture -> 16 kHz mono Float32 chunks
    AC-->>W: audio {sid, samples}
    W->>W: streaming fbank (80-dim) -> chunked Zipformer (61/48) -> greedy CTC
    W-->>TS: tokens {sid, ids}
    TS->>AL: alignObserved(ref, observedChars, final:false)
    AL-->>TS: per-word pending/ok/err
    Note over TS,AL: once the current page reaches its last word,<br/>detectNextPage(nextRef, observed, {previousRef})<br/>checks the next page's opening-word probe
    TS-->>MP: progressive reveal + verdict classes
    opt next page's opening word heard
        TS->>TS: switch activeRef/current page, slice observed tail at nextStart,<br/>load nextRef, keep the same session (worker + mic)
        TS->>MP: render next page and continue revealing there
    end
    U->>D: إيقاف والمراجعة (stop)
    TS->>W: end {sid}
    W-->>TS: done {sid}
    TS->>AL: alignObserved(..., final:true) (or advance once more if next page was heard)
    TS->>MP: review state (unheard words muted)
```

**Components / files:**

- `src/stores/tasmeeStore.js` — session state (`enabled`, `page`, `phase`: `idle` →
  `loading-model` → `compiling` → `starting` → `listening` → `finishing` → `review` /
  `error`), worker orchestration, session ids (`sid`) to drop stale worker replies, results/
  stats, auto page advance, `enable/disable/toggle/start/stop/restart`. Enabling stops audio
  playback, clears selected ayah, and locks the page; `AudioPlayer` is hidden via `App.vue` and
  the sidebar is replaced by a locked notice in `default.vue`. Before a session starts, the
  reciter can pick any verse from the dock or tap any word via **تحديد كلمة** to set the
  starting word; words before the start stay visible and the reference is sliced at that word
  (`sliceReference`). The start is locked as soon as **بدء التسميع** is pressed: the
  selector/button disable, `restart()` keeps the same start, and only exiting/re-entering
  tasmee resets it. While listening, `nextRef` is preloaded for page `page + 1`; token batches
  call `detectNextPage(nextRef, observedChars, { previousRef: currentRef })` once the live
  alignment has reached the current page's last word (`reachedLastWord()`, checked on the
  alignment frontier rather than the shorter observed consonant stream). When it recognizes
  the next page's opening word, `advanceToNextPage()` switches
  `currentRef`/`page`, resets `activeWordOffset`, slices the observed stream at the detector's
  `nextStart`, updates the reader page (`quranStore.setCurrentPage` + `goToPage`), preloads the
  following page, and keeps the worker/microphone session running.
- `src/services/tasmee/audioCapture.js` + `public/tasmee/worklet.js` — mic capture. Tries a
  16 kHz `AudioContext` + AudioWorklet (2048-sample chunks) first; Firefox rejects a
  MediaStreamSource whose stream rate differs, so it falls back to the device-rate context
  with `StreamResampler` (streaming linear interpolation in `resampler.js`, exact at block
  boundaries) to 16 kHz; ScriptProcessorNode fallback if AudioWorklet is unavailable. Cleans
  up tracks/contexts on failure and maps errors to Arabic messages.
- `src/services/tasmee/tasmeeWorker.js` — dedicated worker bundled by Vite (`?worker`), imports
  `onnxruntime-web/wasm` (no bundled JSEP). Serialized job queue with `sid`. Loads
  `/models/quran_phoneme_zipformer.onnx` (~72.7 MB) and `/models/ort/ort-wasm-simd-threaded.{mjs,wasm}`
  (~11 MB) itself, checking Cache API `tasmee-model` first then network + `cache.put`, and
  hands ORT blob URLs for both runtime files (direct `wasmBinary` stalled Firefox). Streams
  16 kHz Float32 → `StreamingFbank` (80-dim Kaldi fbank, verified against Python) → chunked
  Zipformer chunks (61 frames, shift 48, cache tensors from `modelIo.json`) → greedy CTC
  tokens (blank 250).
- `src/services/tasmee/aligner.js` + `skeleton.js` + `tokenTable.js` — builds the page's
  flattened consonant-skeleton reference from `tasmee` tokens (also flags a displayed leading
  basmalah via `hasBasmalah`), lists verse starts (`referenceVerseStarts`), optionally slices
  the reference at a chosen start word (`sliceReference`) so recitation can begin at a later
  surah/verse on a multi-surah page, converts observed token ids to consonants, and runs a
  semi-global DP alignment (reference suffix may remain unattempted; observed stream fully
  explained; match +26 / substitution −4 / deletion −4 / insertion −5 ×10). Each reference
  consonant maps to a word → per-word verdict: pending until consumed, `ok` if all consonants
  matched, `err` if substituted/deleted. Word-initial hamzat wasl `ء` on words starting with
  `ٱ` is treated as optional (pronounced in isolation, elided in connected recitation).
  Stopping early (`final: true`) turns a partially-heard word into `err` and leaves untouched
  words `pending`. `detectNextPage(ref, observed, { previousRef })` aligns the current page
  reference + the next page's optional basmalah + an opening-word probe against the observed
  stream with free leading/trailing observed skip; detection requires crossing the current
  page reference and matching the probe (ratio ≥ 0.72; default trailing tolerance up to 6
  reference consonants scaled by probe length). The probe starts at the first word's consonant
  count padded to at least 6 consonants, so the page turns as soon as the opening word is
  recognized rather than after its ayah; if that short probe is too noisy it retries with 16
  then 64 consonants (12 and 47 matches respectively). Requiring the current page reference
  first rejects repeated phrases inside the current page. It returns `nextStart` (observed
  index of the next page's first word, after any recited basmalah) so the store can slice the
  observed tail. Without `previousRef` it aligns the probe alone (handy for tests), accepting
  an optional recited basmalah when its match coverage passes the basmalah branch.
- `src/components/TasmeeDock.vue` — always-accessible bottom dock: phase badge/progress
  (model download %, compiling, preparing mic, listening, final analysis, review), a start
  row (**ابدأ من** verse select + **تحديد كلمة** word picker, disabled and shown as **البداية
  مثبتة** once a session starts), live/review stats chips, primary action (بدء التسميع /
  إيقاف والمراجعة / إعادة المحاولة / إلغاء), info popover (local/privacy note, model credit
  `quran-phoneme-zipformer` / Quran-Lab / author Muno459, license and no-profit statement,
  teacher disclaimer), exit button.
- `src/components/MushafPage.vue` — masks mapped words (`tasmee-masked`), reveals verified
  words progressively: `tasmee-ok`, `tasmee-err`; at review untouched pending words show
  `tasmee-review-pending` (muted) while live pending stays masked. Words before the chosen
  start are not masked (`wordVerdict` ignores indices before `activeWordOffset` and offsets
  results by it; `activeWordOffset` resets to 0 when the page auto-advances), and the start
  word on `startPage` gets `tasmee-start-word`; while picking, all words show
  `tasmee-start-candidate` and clicking one sets the start. `glyphWordMap` maps each displayed
  glyph span to its reference word(s); `gmap` glyphs aggregate verdicts with precedence
  `err > ok > pending`. Word clicks/hover are gated off outside the pre-start picker.
- `src/components/MushafSlider.vue` — Swiper touch/keyboard disabled and page locked while
  tasmee is active (navigation would misalign against the session reference).
- **Verdict semantics + disclaimer:** approximate learning aid, not a grade. Green = matched,
  red = needs review (hover/title explains). UI explicitly warns results can be wrong and do
  not replace a teacher; app is free with no ads/paywall.

**Offline behavior:** model/ORT are not part of the 47-bundle IndexedDB prep pack; the first
tasmee session downloads ~83 MB and stores it in Cache Storage `tasmee-model` (both the
worker's explicit Cache API and Workbox `CacheFirst` route). Subsequent sessions, including
fully offline reloads with the server down, initialize the worker from cache. App shell,
page JSON (with `tasmee`), and `/tasmee/worklet.js` are precached.

**Known limits:** whisper/quiet audio, recitation style, and connected-joint rules (e.g.
hamzat wasl, madd length, occasional consonant confusions) can produce false errors; the
aligner treats any substituted/deleted consonant as an error rather than a soft warning.
Auto page turn is approximate too: it normally fires as soon as the opening word of the next
page is recognized (including after an optional recited basmalah); heavy noise on that word
falls back to 16/64-consonant probes and can delay the turn by a few words, or less commonly
miss the transition until the next flush, and boundary slicing can be off by a character or
two under substitutions/deletions (leading extra chars are tolerated as insertions; aligner
tests cover early opening-word detection for all 603 transitions, 10% probe substitutions,
omitted basmalah, and no false turns on the current page alone).
Verified E2E: page 1 masks 29 mapped words (7 ayah-number glyphs stay unmasked); synthetic
real-audio recitation resolved all words and, continuing into Al-Baqarah, auto-turned to page
2 while still listening (13 words revealed, review muted 21 untouched words); restart returned
to the locked page 1 / `1:1` start; page 27 renders 130 words with 125 mapped and 14 glyph
spans for merged-glyph `2:181`; page 587 (end of surah 82 + start of surah 83) can start at
`83:1` via the verse select or at `83:2` by tapping a word, with the start locked after
pressing start; offline reload after killing the preview server reaches `listening` with
cached model; zero external resource requests.

---

## 4. Audio pipeline

`audioStore.js` + `AudioPlayer.vue` + `AyahModal.vue`

```mermaid
sequenceDiagram
    participant U as User
    participant L as AudioPlayer/AyahModal
    participant AS as audioStore
    participant Q as quranStore
    participant API as alquran.cloud

    U->>L: click play / word
    L->>AS: playAyah("2:255")
    AS->>AS: pause previous, clear onended
    AS->>API: GET /v1/ayah/2:255/{reciter}
    API-->>AS: { data: { audio: "...mp3", page: 42 } }
    AS->>AS: new Audio(url).play()
    AS->>Q: if page changed → setCurrentPage + goToPage
    AS-->>L: isPlaying=true
    Note over AS: onended → if isContinuous → playNextAyah()
```

- **Reciters** are hard-coded (6): Alafasy, Minshawi, Husary, Abdul Basit, Sudais, Hudhaify.
- **Continuous mode** (`isContinuous`, default `true`, persisted): on `ended`, computes the next `surah:ayah` from `chapters` totals, wraps to the next surah, and stops at `114:6`.
- **Prev/next** buttons use the same chapter metadata.
- **No seek bar / progress / duration**; **no request caching** (each ayah = one metadata fetch).

---

## 5. State management

Two active Pinia stores + two legacy stores.

### `quranStore` (active) — `src/stores/quranStore.js`
| State | Meaning | Persisted |
|-------|---------|-----------|
| `bookmarks[]` | Saved ayahs (`{verse_key, surah, ayah, text, translation}`) | ✅ |
| `currentSurah[]` | Chapter id(s) on the current page | ✅ |
| `currentPage` | 1–604 | ✅ |
| `lastRead` | Mirrors `currentPage` | ✅ |
| `settings` | `{ translation, fontSize, theme }` | ✅ |
| `selectedAyahKey` | Opens the modal | ❌ |
| `pageFirstVerseKeys{}` | Page → first verse key | ❌ |
| `swiperEl` | Live Swiper instance | ❌ |

Storage key: **`quran_app_data_v2`**. `saveToStorage()` is called by most setters.

### `audioStore` (active) — `src/stores/audioStore.js`
| State | Meaning | Persisted |
|-------|---------|-----------|
| `isPlaying`, `currentAyahKey`, `audioElement`, `loading` | Playback runtime | ❌ |
| `isContinuous` | Auto-advance | ✅ |
| `reciter` | Selected reciter id | ✅ |
| `reciters[]` | Static list | ❌ |

Storage key: **`quran_audio_data_v2`**.

### Legacy / unused
- `src/stores/bookmarks.js` — separate `quran-bookmarks` key; never imported.
- `src/stores/counter.js` — Vue starter leftover; never imported.

> **Persistence is manual**, even though `pinia-plugin-persistedstate` is installed. Do not assume plugin persistence.

---

## 6. Search flow

`SearchBar.vue` → `quranServices.search(query)` → `alquran.cloud/v1/search/{query}/all/ar.sahih`.

- Debounced **500 ms**, minimum **3 characters**.
- Maps `response.data.matches` → `{ key, text, surahName, ayahNumber, page }`.
- On click: `setCurrentPage(page)` + `goToPage(page)` + `setSelectedAyahKey(key)`.
- Click-outside is handled by a locally-defined `vClickOutside` directive.

> The mapping assumes the API returns `page` per match. If absent, navigation silently does nothing.

---

## 7. Theming

- Tailwind `darkMode: 'class'`; `ThemeToggle` toggles `settings.theme` and adds/removes `.dark` on `<html>`.
- Persisted in `quran_app_data_v2.settings.theme`.
- `index.html` inline script applies it pre-paint to avoid flash.
- Most components carry `dark:` variants.

---

## 8. PWA / offline

`vite.config.js` → `VitePWA({ registerType: 'autoUpdate', injectRegister: null, ... })`, registered
from `src/main.js` via `registerSW({ immediate: true })` so a slow third-party asset cannot delay
the service worker.

- **Precache** (`globPatterns`): `js, css, html, ico, png, svg, ttf, json` plus the two small
  header fonts (`sura_names.woff2`, `UthmanicHafs1Ver18.woff2`). This includes **all 604 page
  JSON files (schema v2, ~3.44 MB) + manifest + `/tasmee/worklet.js`** → build reports
  **617 entries / ~4.2 MB**. The 604 page fonts are deliberately excluded (`globIgnores` also
  drops two unused KFGQPC `.ttf` files and `models/**`), and so are the generated `.bin`
  bundles (they are fetched once by the prep screen, then stored in IndexedDB).
- **Runtime caching:**
  - `/fonts/p*.woff2` → `CacheFirst`, 604 entries, 1 year → fallback when the user skips the
    offline pack: each page font is fetched **once**, on first view of that page, and then works
    offline.
  - `/models/*.{onnx,wasm,mjs}` → `CacheFirst` cache `tasmee-model` (12 entries, 1 year) →
    first tasmee use downloads the ~83 MB phoneme model + local ORT runtime; the worker also
    fetches/puts those files through the same Cache API so offline works even before the SW
    controls the page.
  - `api.alquran.cloud/v1/*` → `CacheFirst`, 500 entries, 30 days.
  - `cdn.islamic.network/quran/audio/*` → `CacheFirst`, 100 entries, 7 days.
- **IndexedDB pack (`quran-mushaf-pack`):** stores `pages` (parsed schema v2 page JSON, keyed by
  page), `fonts` (`ArrayBuffer` woff2 bytes, keyed by page), and `meta` (`version = 2`).
  `getFont` accepts cross-realm `ArrayBuffer`s (Firefox IDB values fail `instanceof ArrayBuffer`).
- **Offline:**
  - After the prep screen completes: app shell + all 604 page JSONs + fonts are on the device;
    any page (even never opened) renders fully offline with zero network requests. **Verified in
    real Firefox**: fresh prep → 604/604 IDB, pages 100/300 zero page/font requests; reload with
    preview server killed → renders pages 42/250/1 offline. Pause at 91/604 → resume to 604;
    deleting one bundle (591/604) → reload → resume fetches only that bundle (`b21.bin`).
  - If the user skips: page text + app shell are precached; fonts are cached per page as they are
    read. A page opened before works offline; a page **never** opened needs its 78 KB font
    download and offline shows a retry message. Audio/tafsir remain cache-on-first-use.
- **Missing icons:** manifest references `pwa-192x192.png`, `pwa-512x512.png`; `includeAssets` references `apple-touch-icon.png`, `masked-icon.svg`. None exist in `public/`.

---

## 9. Design decisions & trade-offs

| Decision | Benefit | Cost |
|----------|---------|------|
| One font per page | Pixel-faithful Madinah layout | 604 font files (~46 MB), bundled into 47 packs for the one-time offline prep, else loaded on demand and runtime-cached |
| Precomputed per-page JSON | No runtime grouping, instant render, offline-ready | ~1 MB generated data committed; regenerate on rule changes |
| Manual localStorage | Simple, explicit | Boilerplate; easy to forget a setter |
| Swiper over CSS scroll | Smooth RTL page flipping | 604 slide nodes; virtual module unused |
| Hand-maintained datasets | Full control, no runtime parse | Drift risk vs. `quran-json` package |
| Global overlays in `App.vue` | Persist across swipes | Modals/player independent of route |
| Local ONNX phoneme model + skeleton alignment | Private, offline, word-level verdicts, no cloud API | ~83 MB first-use download; approximate verdicts can mark valid recitation wrong |
| Cache model/ORT in worker via Cache API + SW | Works offline even when SW misses worker fetch | Duplicates Workbox route logic in `tasmeeWorker.js` |

---

## 10. What is NOT here

- No backend, auth, database, or analytics.
- No linting or type-checking; only Node self-checks for the tasmee pure pipeline
  (`npm run test:tasmee`), no full-app test runner.
- No i18n framework (Arabic strings are hard-coded; UI is RTL).
- No state hydration beyond localStorage.
- Tasmee is an approximate learning aid, not an authoritative grading engine; no diacritic/
  madd/tajweed grading or teacher review workflow yet.
