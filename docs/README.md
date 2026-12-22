# Quran App — Documentation Hub

> **Purpose:** A durable knowledge base for studying, analyzing, maintaining, and improving this project. Read these docs before touching code.
>
> **Last analyzed:** 2026-12-22 · **App version:** 0.0.0 · **Branch:** `tasmee`

---

## Start here (reading order)

| # | Document | What it answers | Time |
|---|----------|-----------------|------|
| 1 | **[STATUS.md](./STATUS.md)** | What works, what doesn't, health metrics, build result | 5 min |
| 2 | **[ARCHITECTURE.md](./ARCHITECTURE.md)** | How the app is wired: rendering pipeline, audio, state, routing | 15 min |
| 3 | **[FILES.md](./FILES.md)** | Every file: purpose, key functions, active/dead | 10 min |
| 4 | **[API_AND_DATA.md](./API_AND_DATA.md)** | External APIs, schemas, local datasets, persistence keys | 10 min |
| 5 | **[ISSUES.md](./ISSUES.md)** | Bugs, risks, technical debt, prioritized roadmap | 10 min |
| 6 | **[DEV_GUIDE.md](./DEV_GUIDE.md)** | Setup, scripts, conventions, recipes, troubleshooting | 10 min |
| 7 | **[PAGE_DATA_PIPELINE.md](./PAGE_DATA_PIPELINE.md)** | How the 604 local page JSONs are generated, validated, and consumed | 5 min |

---

## 60-second summary

A **Vue 3 + Vite** web app that renders the **Madinah Mushaf** (Hafs narration) page-by-page. Each of the **604 pages** is drawn with its own embedded Uthmanic `.woff2` font, so the Arabic glyph layout matches the printed Mushaf. Page text comes from a **committed local dataset** (`public/data/pages/*.json`, schema v2, generated from the quran.com CDN API and augmented with tasmee reference tokens); audio, translation, and tafsir come from **alquran.cloud**. State is persisted manually in `localStorage` via Pinia stores. It is a **PWA**: on first launch a start screen offers a one-time download of all 604 pages + fonts (47 `QFB2` bundles, ~49 MB) into **IndexedDB**, after which every page opens fully offline with zero page/font network requests; the download is pausable/resumable and can be skipped for on-demand font loading (install icons still missing).

It also includes **تسميع (tasmee)** — an offline recitation-verification mode: words are hidden, the microphone is captured locally, a local ONNX phoneme model (`quran-phoneme-zipformer`, ~83 MB model + ORT, cached on first use) turns the recitation into phoneme tokens, and a consonant-skeleton aligner reveals words progressively with `ok` / `err` verdicts. When the opening word of the next page's opening ayah is heard, the page turns automatically and the same session continues there; stopping ends in a final review with unheard words muted. Audio never leaves the device. Verdicts are an approximate learning aid, not a grade, and the UI warns that results can be wrong and do not replace a teacher.

**One-line mental model:**

> `OfflinePrep` (one-time pack) → `Swiper (604 slides)` → `MushafPage` (IndexedDB/local page JSON → render precomputed lines with `p{N}` font) → click word → `AyahModal` / `AudioPlayer`, or toggle **تسميع** → `TasmeeDock` + local worker/aligner → masked words reveal with verdicts.

---

## Status at a glance

| Area | State |
|------|-------|
| Production build | ✅ Passes (`vite build`, ~7 s) |
| Reading / page navigation | ✅ Working |
| Single-page view | ✅ Working |
| Audio playback + continuous mode | ✅ Working |
| Translation / tafsir modal | ✅ Working |
| Tasmee (تسميع) local recitation aid | ✅ Working — approximate verdicts, model cached on first use |
| Bookmarks | ⚠️ Works, but cannot jump to the ayah's page |
| Search | ⚠️ Works, depends on API `page` field |
| Dark mode | ✅ Working |
| PWA / offline | ✅ Offline pack (IndexedDB, schema v2) / SW precache / tasmee model cache; install icons missing |
| Routing (Home/Surah/Bookmarks views) | ❌ Dead — layout has no `<router-view>` |
| Tests / lint / type-check | ⚠️ `npm run test:tasmee` (27 Node self-checks); no full-app tests, lint, or TS |

Full detail: **[STATUS.md](./STATUS.md)**.

---

## Tech stack

| Concern | Choice | Version |
|---------|--------|---------|
| UI framework | Vue 3 (Composition API, `<script setup>`) | `^3.5.13` |
| Build tool | Vite | `^6.2.4` (installed 6.3.5) |
| State | Pinia (manual localStorage persistence) | `^3.0.1` |
| Routing | Vue Router (HTML5 history) | `^4.5.0` |
| Styling | Tailwind CSS + scoped CSS | `^3.4.17` |
| Carousel | Swiper (Virtual, Keyboard modules) | `^11.2.8` |
| PWA | vite-plugin-pwa (Workbox `generateSW`) | `^1.2.0` |
| Tasmee inference | `onnxruntime-web` WASM in a Web Worker + local `quran-phoneme-zipformer` ONNX model | `^1.22.0` |
| Devtools | vite-plugin-vue-devtools | `^7.7.2` |
| Formatting | Prettier (no semicolons, single quotes, width 100) | `3.5.3` |

Runtime verified with **Node v24.15.0 / npm 11.12.1**.

---

## Repository layout (high level)

```
quran-app/
├── docs/                     ← you are here
├── public/
│   ├── data/                 ← generated local page dataset (604 schema v2 JSON + manifest)
│   ├── favicon.ico
│   ├── fonts/                ← 604 page fonts (p1…p604.woff2) + 6 extras (~49 MB)
│   ├── font-bundles/         ← generated preview/dev: 47 QFB2 bundles for the offline pack (gitignored)
│   ├── models/               ← local tasmee ONNX model (~72.7 MB), ORT wasm (~11.2 MB), tokens, license
│   └── tasmee/worklet.js     ← mic AudioWorklet capture processor
├── scripts/                  ← data fetch/augment/validate, pack-resources, test-tasmee, tasmee reference
├── src/
│   ├── App.vue               ← root: OfflinePrep gate → router-view + AyahModal + AudioPlayer/TasmeeDock
│   ├── main.js               ← createApp + Pinia + Router
│   ├── chapters.js           ← 114 surah metadata
│   ├── router/index.js       ← 3 routes (nested under default layout)
│   ├── layouts/default.vue   ← shell: floating top bar (click main to toggle) + overlay sidebar + full-bleed MushafSlider
│   ├── components/           ← 16 components (12 active, incl. OfflinePrep, TasmeeDock)
│   ├── stores/               ← 5 stores (3 active incl. tasmeeStore, 2 legacy)
│   ├── services/             ← APIs + localPageService, fontService, offlinePackService, tasmee/ pipeline
│   ├── utils/                ← hand-maintained Quran datasets
│   ├── views/                ← 3 stub views (never rendered)
│   └── assets/               ← Tailwind entry + base CSS
├── index.html                ← RTL shell, anti-flicker theme script, font-faces
├── vite.config.js            ← Vue, DevTools, PWA/Workbox (precache + tasmee-model cache), `@` alias
├── tailwind.config.js        ← dark mode `class`, fonts, colors
├── postcss.config.js
├── jsconfig.json             ← `@/*` path alias for editor
└── package.json
```

Full file-by-file reference: **[FILES.md](./FILES.md)**.

---

## Glossary (Arabic + technical)

| Term | Meaning |
|------|---------|
| **Mushaf** | The bound, printed Quran (as opposed to a digital list of surahs). |
| **Surah** | A chapter of the Quran (114 total). |
| **Ayah** | A verse. |
| **Juz** | One of 30 equal reading parts of the Quran. |
| **Hizb** | Half of a juz (60 total). |
| **Rub' al-Hizb** | Quarter of a hizb (240 total); a reading marker. |
| **Basmalah** | The phrase "بسم الله الرحمن الرحيم" opening most surahs. |
| **Uthmani script** | The standardized Quranic orthography used in printed Mushafs. |
| **Hafs** | The most common narration (qira'ah) of the Quran. |
| **Madinah Mushaf** | The 604-page printed layout this app imitates. |
| **Page font (`p{N}`)** | A per-page font whose glyph widths reproduce that page's exact line layout. |
| **Verse key** | Identifier `"surah:ayah"` (e.g. `2:255`). |
| **Location** | Word-level identifier `"surah:ayah:word"` (e.g. `2:255:3`). |
| **SW / Workbox** | Service Worker; Workbox is the caching library used by the PWA plugin. |
| **Tasmee (تسميع)** | Recitation from memory with the text hidden; here the offline verification mode using the local phoneme model. |
| **Auto page turn** | Tasmee detects the next page's opening word in the live token stream and switches the active page without ending the session. |
| **CTC / phoneme token** | Connectionist Temporal Classification output of the model — a sequence of Quran phoneme token ids (251 vocab, blank 250) aligned to reference consonant skeletons. |
| **ONNX / ORT** | Open Neural Network Exchange model format and `onnxruntime-web` (WASM) inference runtime, run locally in a worker. |

---

## How to keep these docs useful

- Update **STATUS.md** and **ISSUES.md** whenever behavior or priorities change.
- When adding/removing a file, update **FILES.md**.
- When an API or storage key changes, update **API_AND_DATA.md**.
- Keep line-number references soft (file + function name) so docs survive refactors.
