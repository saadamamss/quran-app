# Page Data Pipeline

> **Status:** M1–M4 + offline pack + tasmee data complete — 604 page JSON files (schema v2),
> generator, tasmee augmentation, validator, local loader, `MushafPage` renders precomputed
> lines, neighbours are preloaded, the dataset is precached for offline use, and a one-time
> start-screen download stores all 604 pages + fonts in IndexedDB (47 `QFB2` bundles) for
> zero-request / fully offline reading.
> **Branch:** `tasmee`.
> **Source of truth:** `scripts/fetch-pages.mjs` (generator), `scripts/augment-pages.mjs`
> (tasmee reference augmentation), and `scripts/validate-pages.mjs` (validator).

---

## 1. Why this exists

Historically `MushafPage.vue` fetched a full quran.com page payload (~17–70 KB) on every page
view, then re-derived the 15-line Mushaf layout in the browser: grouping words by
`line_number`, inventing missing lines, deciding where basmalahs and surah headers go, and
looking up hizb/rub markers. That was slow (network + JSON parse + heuristic work per page),
wasteful (most fields were never rendered), and impossible to use offline.

The pipeline precomputes all of that once, offline, and stores **one small JSON file per page**
(~0.5–1.3 KB each). The renderer becomes a dumb loop over `lines[]`.

**Measured reduction** (sample pages):

| Page | API payload | Lean JSON | Reduction |
|-----:|------------:|----------:|----------:|
| 1 | 16.9 KB | 0.46 KB | ~97% |
| 42 | 65.6 KB | 1.16 KB | ~98% |
| 604 | 34.3 KB | 0.86 KB | ~98% |

Whole dataset: **604 files, ~3.44 MB raw** (schema v2; ~1 MB of layout JSON + ~2.4 MB tasmee
reference tokens).

---

## 2. Output layout

```
public/data/
├── manifest.json          ← pretty-printed summary + per-file stats + anomalies
└── pages/
    ├── 1.json             ← minified, one per Mushaf page
    ├── 2.json
    └── …604.json
```

Both the page files and the manifest are **committed to the repo** so builds are
deterministic and need no network.

### 2.1 Page schema (`schemaVersion: 2`)

```jsonc
{
  "schemaVersion": 2,
  "page": 42,                 // 1..604, matches filename
  "juz": 3,                   // 1..30
  "hizb": 5,                  // 1..60 (max hizb touched on the page)
  "rub": 17,                  // 1..240 (max rub' touched on the page)
  "surahs": [2],              // chapter ids appearing on the page
  "firstVerse": "2:253",      // first verse on the page (fast "play page")
  "hizbLine": 1,              // 1..15 or null — line carrying the rub' marker
  "hizbLabel": "الحزب",       // Arabic label, or null
  "lines": [ /* ordered 1..15 */ ],
  "tasmee": { /* per-verse tasmee data, see 2.3 */ }
}
```

`lines[].runs[].words` still hold the **page-font PUA glyph text** used for rendering;
`tasmee` is additive and stores real Arabic words + phoneme reference tokens for the tasmee
feature. Page JSON grew from ~0.96 MB to **~3.44 MB** raw after schema v2 (the token stream is
base64 uint8), ~4.2 MB precached in total with the app shell.

### 2.3 Tasmee data (`tasmee`)

`tasmee` is an object keyed by verse (`"2:181"`), in page reading order. Each entry:

```jsonc
{
  "words": ["ٱلْبِرَّ", "..."],           // normal Arabic words, one per reference word
  "tokens": "<base64 uint8>",             // reference phoneme token ids (0..250)
  "bounds": [0, 4, 10, ...],              // length words.length + 1; token offsets per word
  "gmap": [1, 1, 2, 1, ...]               // optional; merged-glyph map (see below)
  // legacy files may also include "mut": [...] — ignored by the runtime
}
```

- **Reference source:** `scripts/data/tasmee-verses.json` — generated from the
  `quran-phoneme-zipformer` tokenizer/reference (all 6,236 verses, 77,433 words, 311,886
  tokens). `tokens` are base64-encoded uint8 ids from the 251-token vocabulary
  (`public/models/tokens.txt`, id 250 = CTC blank).
- **`bounds`** partition the token stream per word; `bounds.length === words.length + 1`,
  `bounds[0] === 0` and `bounds[n] === tokens byte length`.
- **`mut`** (optional, legacy) may still exist in committed page files and manifest stats for
  backward compatibility; the aligner/UI do not read it.
- **`gmap`** (optional) is present only for the four verses where the quran.com page data
  merges two Quran words into one PUA glyph item: `2:181`, `8:6`, `13:37`, `37:130`. It lists
  how many reference words each **displayed** glyph represents (excluding the trailing
  ayah-number glyph) and sums to `words.length`. All other verses are 1:1. `MushafPage` maps
  span → reference word(s) using this; glyph verdict precedence is
  `err > ok > pending`.

### 2.2 Line types

```jsonc
// A normal line of Mushaf text.
{ "type": "words", "center": true, "runs": [["2:253", ["ﭑ ﭒ", "ﭓ", "ﭔ"]]] }

// The basmalah line that opens a surah.
{ "type": "basmalah" }

// A surah header / name line.
{ "type": "surah", "chapter": 3 }
```

| Field | Meaning |
|-------|---------|
| `type` | `words` \| `basmalah` \| `surah` |
| `center` | Optional `true` when the line must be centered (pages 1–2 and `CLines` pages). May appear on any line type. |
| `runs` | Array of `[verseKey, [wordText, …]]`, preserving reading order. A line can mix the end of one ayah and the start of the next, hence multiple runs. |
| `chapter` | Chapter id, only on `surah` lines. |

`wordText` is the API's `word.text` — the **page-font glyph text** (e.g. `ﭑ ﭒ`) that matches
`public/fonts/p{N}.woff2`. It is **not** `text_uthmani`; do not substitute one for the other.
Ayah-number markers (`char_type_name: "end"`) are included as ordinary word entries, because
the current UI renders them as part of the line.

---

## 3. Generating the data

```bash
# All 604 pages (resumable, skips valid existing files)
npm run data:fetch

# Selected pages
node scripts/fetch-pages.mjs --only 1,2,42,187,604

# A range, more parallelism, pretty output, custom dir
node scripts/fetch-pages.mjs --from 100 --to 200 --concurrency 8 --pretty
```

| Flag | Default | Effect |
|------|---------|--------|
| `--from N` / `--to N` | `1` / `604` | Page range. |
| `--only 1,2,42` | — | Explicit page list (overrides range). |
| `--concurrency N` | `6` | Parallel requests. |
| `--out DIR` | `public/data` | Output directory. |
| `--force` | off | Refetch even if a valid file exists. |
| `--pretty` | off | Pretty-print page JSON (default minified). |
| `--no-manifest` | off | Skip `manifest.json`. |
| `--dry-run` | off | Transform but write nothing. |
| `--retries N` | `5` | Attempts per page with exponential backoff. |

**Resume:** without `--force`, any existing file that parses and has `page` + non-empty `lines`
is reused. Safe to interrupt and restart.

**Source query** is locked in the script (`mushaf=2`, `words=true`, `filter_page_words=true`)
so the glyph text stays aligned with the page fonts. Do not change it without regenerating and
re-validating the whole dataset.

### 3.1 Tasmee augmentation (required after any page regeneration)

```bash
# Merge scripts/data/tasmee-verses.json into every page JSON + manifest (schema v2)
npm run data:augment

# Verify all 604 pages already have complete tasmee data (no writes)
node scripts/augment-pages.mjs --check

# Custom dataset directory / reference file
node scripts/augment-pages.mjs --dir /tmp/sample --reference scripts/data/tasmee-verses.json
```

`scripts/augment-pages.mjs` reads `public/data/pages/*.json` and the reference, checks glyph
counts (including `gmap` for the four merged-glyph verses), validates token ids/bounds and
legacy mut indices, writes each page with `schemaVersion: 2` + `tasmee`, and updates
`manifest.json` (`schemaVersion: 2`, `tasmee: { reference, verses, words, ... }`; existing
legacy `mutashabihVerses`/`mutashabihWords` stats are retained for data compatibility).
Re-running is idempotent. `npm run data:fetch` only produces v1 layout files, so always run
`npm run data:augment` after a fetch and then `npm run data:validate` and rebuild the offline
bundles (`npm run build` / `prebuild` repacks if sources changed; bump `PACK_VERSION` /
`BUNDLE_FORMAT_VERSION` if the bundle format or stored schema changes).

---

## 4. Layout rules the generator encodes

The API gives each word a `line_number` (1–15) but leaves **reserved lines empty** where the
Mushaf prints a basmalah or a surah header. The generator fills those gaps deterministically:

1. **Group** all words by `line_number`, preserving reading order.
2. **Fill gaps**:
   - If the next non-empty line starts a surah (ayah `1`):
     - **Surah 9 (At-Tawba)** → `surah` header only. *At-Tawba has no basmalah.*
       (Fixes a real bug in the old runtime heuristic.)
     - **Surah 1 (Al-Fatiha)** → the reserved line is dropped, because `1:1` **is** the
       basmalah and is already rendered as words. (Prevents the duplicate basmalah the old
       heuristic displayed on page 1.)
     - otherwise → `basmalah`.
   - Gap at the end of a page → `surah` header, chapter inferred from the next chapter.
   - Pages 1–2 keep their decorative header area behavior (no chapter → line dropped).
3. **Center flags**: page 1, page 2, and every page/line listed in
   `src/utils/CLines.js` (`clines`) get `center: true`.
4. **Metadata**:
   - `juz` from the first verse.
   - `hizb` / `rub` = maximum values touched on the page.
   - `surahs` = chapters whose ayah 1 appears (fallback: first chapter).
   - `hizbLine` / `hizbLabel` only for pages in `src/utils/Hizb.js`
     (`pageshashizbnumber`); the line comes from the rub' verse's first word.
5. **Anomalies** (logged into the manifest, not fatal) cover: basmalah before a non-surah
   start, headers inferred at page end, unknown chapter, empty word lines, `firstVerse`
   mismatch.

---

## 5. Validating

```bash
npm run data:validate

# Partial dataset (skips missing-file errors, e.g. sample runs)
node scripts/validate-pages.mjs --dir /tmp/sample --allow-partial

# Re-fetch pages and compare word counts + first verse
node scripts/validate-pages.mjs --compare 1,2,50,187,604
```

Checks include: all 604 files present; JSON parses; `schemaVersion === 2`; page/juz/hizb/rub/surah
ranges; non-empty `lines` ≤ 15; known line types; non-empty runs and words; verse order never
regresses; `firstVerse` matches the first word run; **Surah 9 never followed by a basmalah**;
**page 1 has no duplicate basmalah line**; manifest schema and per-file stats. Schema v2
additions: `tasmee` is an object keyed by verse; every verse on the page has an entry; `words`
non-empty; `tokens` is valid base64 ≤ 250 ids; `bounds` has `words.length + 1` entries, starts
at 0, ends at token count, and strictly increases; legacy `mut` indices (when present) are
unique and in range; `gmap` length matches displayed glyphs and sums to word count; manifest
`tasmee` stats match page totals.

Exit code is non-zero on any error.

---

## 6. Runtime integration

### M2 — done

1. `src/services/localPageService.js` — `loadPage(n)` fetches `/data/pages/{n}.json`, memoized
   in a `Map`, in-flight requests deduped; `preload([n-1, n+1])` warms neighbours (best-effort).
2. `MushafPage.vue` — renders `pageData.lines` directly. The old `verses`, `pageLines`,
   `pageSurah`, `pageJuz`, `hizbNumber`, `rub_el_hizb`, `rubHizbText`, and `hizbLocation`
   logic is gone. `loadFont()` is unchanged. Header uses `pageData.juz` / `pageData.surahs`;
   marker uses `pageData.hizbLine` / `pageData.hizbLabel` / `pageData.hizb`.
3. `currentSurah` is synced in a `watch` (not a computed) and only written when it changes.

### M3 — done

4. `MushafSlider.vue` — `preloadAround()` warms `currentPage ± 2` JSON on init and on every
   slide change, and warms `currentPage ± 1` **fonts** once the swipe settles.
5. `vite.config.js` — `json` added to Workbox `globPatterns`; the build precaches the 604 page
   files (schema v2) + manifest + app shell (**617 entries / ~4.2 MB**).
6. `quranServices.getPage` was removed; the app no longer calls the CDN from the browser.

### Fonts (M4) + offline pack

Per-page fonts are the one heavy asset: 604 files × ~78 KB ≈ 46 MB. Precaching them all made
the service-worker install slow, so the base mode is **loaded on demand**, with a **one-time
offline pack** start screen for readers who prefer to wait once instead of on each new page:

- `src/services/fontService.js` first tries `offlinePackService.getFont(n)` (IndexedDB). If not
  stored, it fetches `/fonts/p{N}.woff2` through the app's own `fetch()` (so the service worker's
  `CacheFirst` runtime cache is used) and registers a `FontFace` from the bytes, waiting for
  `FontFace.load()` before the page renders. It dedupes and preloads. The `fetch()` + `FontFace`
  path avoids Chromium's CSS font loader, which does not reliably go through the service worker
  and therefore failed offline even when the font was cached.
- `src/services/localPageService.js` first tries `offlinePackService.getPage(n)` (IndexedDB),
  then falls back to fetching `/data/pages/{n}.json`.
- `MushafPage` loads JSON **and** the font in parallel and only paints once the font is ready —
  without this, the private-use glyph codepoints show as garbage symbols.
- `vite.config.js` runtime-caches `/fonts/p*.woff2` with `CacheFirst` (1 year): in skip mode each
  font is downloaded once, then served from cache offline.
- Only the visible pages (±1) load fonts eagerly; on a wide screen that is ~3 fonts, not 7.
- The service worker registers immediately from `src/main.js`
  (`registerSW({ immediate: true })`) instead of waiting for `load`, so a slow third-party
  asset can't delay offline setup.

**Offline pack (47 bundles → IndexedDB):**

- `scripts/pack-resources.mjs` runs automatically via `predev` / `prebuild` (and
  `npm run resources:pack`). It packs 13 pages per bundle into gitignored
  `public/font-bundles/b1.bin … b47.bin` (~49 MB total: ~46.7 MB fonts + ~3.3 MB schema v2
  page JSON). Each bundle contains, per page:
  uint16 page, uint32 jsonLen, uint32 fontLen, minified page JSON bytes, woff2 font bytes
  (10-byte entry header; 12-byte bundle header: `QFB2`, format version 2, count). The script
  reuses bundles newer than their sources; `--force` rebuilds all, `--check` verifies presence.
- `src/services/offlinePackService.js` owns IndexedDB `quran-mushaf-pack` (`pages`, `fonts`,
  `meta`) and the downloader: 2 bundles in flight, retries with backoff, AbortSignal pause,
  atomic per-bundle transaction (13 pages + 13 fonts), skip already-stored bundles, validate
  counts at the end, call `navigator.storage.persist()` best-effort. `meta.version` (format
  version `PACK_VERSION = 2`, matching bundle magic `QFB2`) guards against stale packs; bump it
  (and bundle format version / magic in the script) if the bundled data or format changes.
  `pack-resources.mjs` and `offlinePackService.js` also validate page JSON is
  `schemaVersion: 2` with `tasmee`.
- `OfflinePrep.vue` (gated in `App.vue` before the reader mounts) shows the Arabic start screen:
  download button, bundle/page/MB progress, pause, retry on error, resumable partial state, and
  **تخطي والمتابعة الآن** to skip and use on-demand mode. If IndexedDB is unavailable it explains
  that and lets the user continue.
- After completion, every page (even never opened) reads from IndexedDB — **zero page/font
  network requests** — and works fully offline. Firefox note: `getFont` checks
  `Object.prototype.toString.call(v) === '[object ArrayBuffer]'` because IDB returns ArrayBuffers
  from another realm where `instanceof ArrayBuffer` is false.

**Verified in real Firefox:** prep downloads 47 bundles → 604/604 pages and fonts in IDB; pages
1, 100 and 300 render with no `/fonts/` or `/data/pages/` resource entries; reload then kill the
preview server → pages 42, 250, 1 render offline with correct fonts; pause after 91 pages →
resume to 604; delete bundle 21 (591/604) → reload → resume requests only `/font-bundles/b21.bin`;
skip → page 5 loads via on-demand font/JSON requests and IDB stays empty.

Trade-off: if the user skips the pack, a page never opened needs one 78 KB font before it can
render offline.

### Possible follow-ups

- Add an explicit API fallback if a local file is ever missing (currently it surfaces an error).
- Add a settings action to show/clear/re-download the offline pack and its size.
- Remove the unused KFGQPC `.ttf` files (~0.6 MB) and the dead `Untitled1.woff2`.

---

## 7. Maintenance

Regenerate (and re-validate) whenever:

- the source query or mushaf edition changes: `npm run data:fetch` → `npm run data:augment` →
  `npm run data:validate` → `npm run build` (rebuilds bundles),
- the tasmee reference/token table changes: update `scripts/data/tasmee-verses.json` (and token
  table in `src/services/tasmee/tokenTable.js` for the alignment side) then `npm run
  data:augment`,
- `CLines.js` / `Hizb.js` layout data changes,
- a rendering rule changes (then update generator/augmenter as needed and bump `schemaVersion`).

The dataset is derived data: never hand-edit files in `public/data/pages/`; change the
generator/augmenter instead. `manifest.json` is regenerated on every run and is the quickest
way to spot anomalies and size regressions.
