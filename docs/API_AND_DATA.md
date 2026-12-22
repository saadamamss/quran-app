# APIs, Data & Persistence

> Everything the app reads from the network and stores locally.

---

## 1. External APIs

### 1.1 Page data — quran.com CDN (`qurancdn.com`) — source only

This endpoint is **no longer called at runtime** for reading. It is the source used by
`scripts/fetch-pages.mjs` to generate the committed local dataset
(`public/data/pages/*.json`). `MushafPage.vue` renders that dataset through
`localPageService` (see §2); the old `quranServices.getPage` wrapper has been removed.

```
GET https://api.qurancdn.com/api/qdc/verses/by_page/{page}
    ?words=true
    &per_page=all
    &fields=text_uthmani,chapter_id,chizb_number,text_imlaei_simple
    &reciter=7
    &word_translation_language=en
    &word_fields=verse_key,verse_id,page_number,location,text_uthmani,code_v1,qpc_uthmani_hafs
    &mushaf=2
    &filter_page_words=true
    &from=0:0
    &to=0:0
```

> Note: the query string contains a typo `chizb_number` (should likely be `hizb_number`). The component relies on `hizb_number`/`rub_el_hizb_number` from the returned words/verses, which the API provides regardless.

**Response (shape used by the app):**

```jsonc
{
  "verses": [
    {
      "id": 262,
      "verse_key": "2:255",
      "verse_number": 255,
      "chapter_id": 2,
      "juz_number": 3,
      "hizb_number": 6,
      "rub_el_hizb_number": 22,
      "text_uthmani": "...",
      "page_number": 42,
      "words": [
        {
          "id": 1,
          "location": "2:255:1",
          "verse_key": "2:255",
          "position": 1,
          "line_number": 5,
          "text": "اللَّهُ",
          "text_uthmani": "ٱللَّهُ",
          "code_v1": "...",
          "page_number": 42
        }
      ]
    }
  ],
  "pagination": { "...": "..." }
}
```

**Fields the UI depends on:**

| Field | Used for |
|-------|----------|
| `verses[].words[].line_number` | Grouping words into the 15 lines |
| `verses[].words[].text` | Rendered glyph text |
| `verses[].words[].verse_key` | Click → modal; audio highlight |
| `verses[].words[].location` | Vue `:key` |
| `verses[].verse_number` | Detect ayah 1 (surah starts) |
| `verses[].chapter_id` | Surah headers / page header |
| `verses[].juz_number` | Juz label (`pageJuz`) |
| `verses[].hizb_number`, `rub_el_hizb_number` | Hizb marker |
| `verses[].words[0].line_number` | Rub marker vertical position |

**CORS note:** the CDN requires browser-like headers (`accept`, a quran.com `referrer`) and is
fragile across environments. That is why the dataset is generated **offline by a Node script**
and committed, instead of being fetched from the browser. Runtime reading never touches this
endpoint.

---

### 1.2 Ayah details — alquran.cloud

Used by `AyahModal.vue` (3 parallel-ish fetches per open) and `audioStore.js`.

| Purpose | Endpoint | Notes |
|---------|----------|-------|
| Arabic text | `GET https://api.alquran.cloud/v1/ayah/{key}/ar.sahih` | `key = "2:255"` |
| English translation | `GET https://api.alquran.cloud/v1/ayah/{key}/en.sahih` | Sahih International |
| Tafsir | `GET https://api.alquran.cloud/v1/ayah/{key}/ar.muyassar` | التفسير الميسر |
| Audio | `GET https://api.alquran.cloud/v1/ayah/{key}/{reciter}` | Returns `data.audio` (mp3 URL) and `data.page` |
| Search | `GET https://api.alquran.cloud/v1/search/{query}/all/ar.sahih` | Returns `data.matches[]` |
| Surah list | `GET https://api.alquran.cloud/v1/surah` | Wrapper exists, unused |
| Surah | `GET https://api.alquran.cloud/v1/surah/{n}/{translation}` | Wrapper exists, unused |

**Ayah response (shape used):**

```jsonc
{
  "code": 200,
  "status": "OK",
  "data": {
    "number": 262,                 // global ayah number (1..6236)
    "text": "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ ...",
    "numberInSurah": 255,
    "juz": 3,
    "page": 42,
    "surah": { "number": 2, "name": "سورة البقرة", "englishName": "Al-Baqara" },
    "audio": "https://cdn.islamic.network/quran/audio/128/ar.alafasy/262.mp3"
  }
}
```

**Search response (shape used):**

```jsonc
{
  "data": {
    "count": 12,
    "matches": [
      {
        "number": 262,
        "text": "...",
        "surah": { "number": 2, "name": "سورة البقرة" },
        "numberInSurah": 255,
        "page": 42
      }
    ]
  }
}
```

> `AyahModal` builds an audio URL from `data.data.number` (global number) with `ar.alafasy` **hard-coded**, ignoring the selected reciter. The play button, however, calls `audioStore.togglePlay`, which uses the selected reciter. The stored `ayahData.audio` field is therefore effectively unused.

---

### 1.3 Audio CDN

`https://cdn.islamic.network/quran/audio/128/{reciter}/{globalAyahNumber}.mp3`

- Reciter IDs used: `ar.alafasy`, `ar.minshawi`, `ar.husary`, `ar.abdulsamad`, `ar.abdurrahmaansudais`, `ar.hudhaify`.
- Cached by the service worker (CacheFirst, 100 entries, 7 days).

---

### 1.4 External texture — removed

`MushafPage.vue` previously loaded `https://www.transparenttextures.com/patterns/paper-fibers.png`
for a subtle paper overlay. It was replaced by a **local CSS pattern** (`.paper-texture`,
two small radial gradients); no external texture request is made and `externalResources` in
E2E runs is empty.

---

### 1.5 Tasmee model assets — local (`/models/`, `/tasmee/`)

No CDN/network host: tasmee inference assets are shipped from the app's own origin.

| Path | Size | Purpose |
|------|------|---------|
| `public/models/quran_phoneme_zipformer.onnx` | ~72.7 MB | Quran phoneme Zipformer model (`quran-phoneme-zipformer` from `swaraadam/quran-phoneme-zipformer`, by Quran-Lab / Muno459) |
| `public/models/ort/ort-wasm-simd-threaded.mjs` | ~20 KB | onnxruntime-web 1.22 WASM loader |
| `public/models/ort/ort-wasm-simd-threaded.wasm` | ~11.2 MB | onnxruntime-web 1.22 WASM binary |
| `public/models/tokens.txt` | ~2 KB | 251-token vocabulary (`<blank>` = 250) |
| `public/models/model-io.json`, `src/services/tasmee/modelIo.json` | ~17 KB | Model I/O tensor names/shapes/cache states/chunking (61-frame chunks, shift 48, 80-dim fbank), bundled for the worker |
| `public/models/LICENSE` | ~5.8 KB | Quran-Lab No-Profit License 1.1 (free non-commercial use; no sale/paid features/ads/profit; no attribution required, license file must be retained; hosted service cost-recovery only; share-alike) |
| `public/tasmee/worklet.js` | ~1.6 KB | Local AudioWorklet capture processor (2048-sample mono chunks; precached) |

The model is used only locally in the browser (free app, no ads/paywall/subscription) and
credited in the `TasmeeDock` info panel with a warning that results are approximate and do not
replace a teacher.

**Caching:** `/models/*.{onnx,wasm,mjs}` are excluded from Workbox precache (`globIgnores`)
and runtime-cached `CacheFirst` in Cache Storage `tasmee-model` (12 entries, 1 year). The
worker additionally fetches and `cache.put`s the model + ORT files itself (same cache name)
so they work offline once cached even if the service worker is not controlling the worker
request; it serves ORT `.mjs`/`.wasm` via blob URLs and model bytes as `Uint8Array`.

---

## 2. Local datasets

### `public/data/` — generated page dataset (604 files + manifest)

Precomputed, committed Mushaf page data produced by `scripts/fetch-pages.mjs`, augmented by
`scripts/augment-pages.mjs` from `scripts/data/tasmee-verses.json` (schema v2), and checked by
`scripts/validate-pages.mjs`. One minified JSON per page under `public/data/pages/{n}.json`
(~3.44 MB raw total → ~4.2 MB with app shell precached) plus `public/data/manifest.json`.
Each file contains `schemaVersion: 2`, page metadata (`juz`, `hizb`, `rub`, `surahs`,
`firstVerse`, `hizbLine`, `hizbLabel`), the 15 precomputed `lines[]` (word runs, basmalahs,
surah headers, centering flags), and `tasmee` (per-verse normal Arabic words, base64 reference
phoneme token ids, per-word bounds, and `gmap` for four merged-glyph verses; legacy `mut`
word indices may still be present in the data but are ignored by the runtime). This replaces the old runtime derivation from the quran.com page API. Full schema and
rules: **[PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md)**.

`scripts/data/tasmee-verses.json` is the committed tasmee reference keyed by verse
(`{ w: words, t: base64 tokens, b: bounds, m?: legacy unused indices }`): 6,236 verses,
77,433 words, 311,886 tokens.

The remaining datasets below are **hand-maintained** JS modules. Keep them in sync if the
Mushaf edition changes; the generator also reads `CLines.js` and `Hizb.js`.

### `src/chapters.js`
```js
chapters[1] = {
  number: 1,
  name: 'سورة الفاتحة',
  transliteration_en: 'Al-Faatiha',
  translation_en: 'The Opening',
  total_verses: 7,
  revelation_type: 'مكية',   // or 'مدنية'
  juz: 1,
}
```
Used by: `default.vue` (header name), `AudioPlayer` (names + next/prev), `AyahModal` (name), `SurahList` (metadata), `BookmarksList`.

### `src/utils/FPCH.js`
`FPCh[0..113]` = first page of surah 1..114. Used by `SurahList` to jump.

### `src/utils/JUZ.js`
`JUZ[1..30] = { name, startpage, startatchapt }`. Used by `JuzList`, `default.vue` (current juz), `MushafPage` (juz label).

### `src/utils/Hizb.js`
- `hizpdata`: page → `{ hizbNumber, rub_el_hizb_number, hizbstartpos, chapter_number }`.
- `pageshashizbnumber`: array of pages that display a rub marker.
Consumed by the page generator (`scripts/fetch-pages.mjs`) to precompute `hizbLine`/`hizbLabel`; `MushafPage` reads those fields from the page JSON.

### `src/utils/CLines.js`
`clines = { page: [lineNumbers...] }` for lines that must be centered (e.g. `604: [4, 9, 14, 15]`). Consumed by the generator to set the per-line `center` flag; `MushafPage` just reads `line.center`.

---

## 3. Fonts

| Font | Path | Used for |
|------|------|----------|
| Per-page | `/fonts/p{N}.woff2` (N = 1..604) | Exact Mushaf line layout for page N |
| `surah-name` | `/fonts/sura_names.woff2` | Surah names + stylized numbers (`.surahname`, `.surah-header-font`) |
| `othmani` | `/fonts/UthmanicHafs1Ver18.woff2` | Uthmani text (declared; limited direct use) |
| `thuluth` | `/fonts/thuluth.ttf` | Decorative headings (`.thuluth`) |
| KFGQPC Hafs | 2 `.ttf` files | Declared, not currently referenced in CSS |
| `Untitled1.woff2` | — | Unreferenced |

Total `public/fonts` size ≈ **49 MB**, **610 files** (604 page fonts + 6 extras).

---

## 4. Persistence keys (localStorage)

| Key | Owner | Contents |
|-----|-------|----------|
| `quran_app_data_v2` | `quranStore` + `index.html` bootstrap | `{ bookmarks, currentSurah, currentPage, lastRead, settings }` |
| `quran_audio_data_v2` | `audioStore` | `{ reciter, isContinuous }` |
| `quran-bookmarks` | legacy `stores/bookmarks.js` | unused |

**What is NOT persisted:** `selectedAyahKey`, `pageFirstVerseKeys`, `swiperEl`, playback position, scroll/zoom, search history, and all tasmee session state (`tasmeeStore` is in-memory only; the model cache is Cache Storage, not localStorage).

### IndexedDB — offline pack (`quran-mushaf-pack`, DB version 1)

| Store | Key | Value |
|-------|-----|-------|
| `pages` | page number `1..604` | parsed lean page JSON object |
| `fonts` | page number `1..604` | `ArrayBuffer` (woff2 font bytes) |
| `meta` | `'version'` | integer pack format version (`PACK_VERSION = 2`) |

Written by `offlinePackService.downloadPack()` from 47 `QFB2` bundles (`/font-bundles/b1.bin …
b47.bin`, 13 pages each, ~49 MB total: ~46.7 MB fonts + ~3.3 MB schema v2 JSON; bundle
magic `QFB2`, format version 2). One transaction per bundle stores its 13 pages + 13 fonts;
existing keys are skipped, so downloads are resumable. `meta.version` mismatch clears the pack
(bump `PACK_VERSION` and `BUNDLE_FORMAT_VERSION` + `MAGIC` in `scripts/pack-resources.mjs`
when the bundled resources/format change). `localPageService` and `fontService` read from here
first, falling back to network fetch when an entry is absent. Firefox IDB `ArrayBuffer`s come
from another realm (`instanceof ArrayBuffer` is false), so `getFont` checks the
`Object.prototype.toString` tag.

### Cache Storage (`tasmee-model`)

| Key | Value |
|-----|-------|
| `/models/quran_phoneme_zipformer.onnx` | ONNX model bytes (response stored by worker / Workbox) |
| `/models/ort/ort-wasm-simd-threaded.mjs` | ORT WASM loader |
| `/models/ort/ort-wasm-simd-threaded.wasm` | ORT WASM binary |

First tasmee session downloads ~83 MB; subsequent sessions and offline use read from this cache
(worker checks it before network). Not part of the 47-bundle IndexedDB pack. Workbox also keeps
`mushaf-page-fonts`, `quran-api-cache`, `quran-audio-cache`, and the precache.

---

## 5. Service-worker caching matrix

| Resource | Precached | Runtime cached | Offline? |
|----------|-----------|----------------|----------|
| App JS/CSS/HTML | ✅ | — | ✅ |
| Header/UI fonts (`sura_names`, `UthmanicHafs1Ver18`, `thuluth`) | ✅ | — | ✅ |
| Local page JSON (`/data/pages/*.json`, schema v2) | ✅ (~3.44 MB + shell = 617 entries / ~4.2 MB) | — | ✅ |
| All 604 page fonts | ❌ (~46 MB) | ✅ `CacheFirst` 1 year (`mushaf-page-fonts`, skip mode) | ✅ via prep pack (IDB); in skip mode ✅ after first view of that page, ❌ before |
| Font/page bundles (`/font-bundles/*.bin`) | ❌ | ❌ | not needed after prep pack is stored in IDB |
| Tasmee model + local ORT (`/models/*.onnx/.wasm/.mjs`) | ❌ | ✅ `CacheFirst` 1 year (`tasmee-model`) + worker Cache API | ✅ after first tasmee session (~83 MB download once) |
| Tasmee worklet (`/tasmee/worklet.js`) | ✅ | — | ✅ |
| alquran.cloud API | ❌ | ✅ `CacheFirst` 30d | ✅ after first use |
| islamic.network audio | ❌ | ✅ `CacheFirst` 7d | ✅ after first play |
| qurancdn page API | ❌ | ❌ | — no longer used at runtime |
| transparenttextures PNG | — | — | removed (local CSS `.paper-texture`) |

**Impact:** page text comes from the app's own origin (precached JSON + IndexedDB offline pack),
so reading works fully offline with no CORS dependency. With the pack completed, all 604 pages
and fonts come from IndexedDB with **zero page/font network requests**; if the pack is skipped,
fonts remain cache-on-first-view via the service worker. The tasmee pipeline (mic → local
worker → ONNX WASM) never sends audio over the network; the model and ORT runtime are cached
on first use and then work offline. See [ISSUES.md](./ISSUES.md).
