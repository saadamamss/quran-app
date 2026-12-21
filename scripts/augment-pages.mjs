#!/usr/bin/env node
/**
 * Augment every generated Mushaf page with tasmee (recitation verification)
 * data: normal Arabic words, reference phoneme-token ids (base64 uint8),
 * per-word token bounds, and mutashabih word flags.
 *
 * Inputs:
 *   public/data/pages/{1..604}.json      layout produced by fetch-pages.mjs
 *   scripts/data/tasmee-verses.json      per-verse words/tokens/bounds/flags
 *
 * Output:
 *   public/data/pages/{1..604}.json      schemaVersion 2 (+ `tasmee`)
 *   public/data/manifest.json            schemaVersion 2 + tasmee stats
 *
 * Usage:
 *   node scripts/augment-pages.mjs
 *   node scripts/augment-pages.mjs --check
 *   node scripts/augment-pages.mjs --dir public/data
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const TOTAL_PAGES = 604
const SCHEMA_VERSION = 2

// The quran.com API occasionally merges two Quran words into one PUA glyph
// entry (and also adds the ayah-number glyph as the final entry). For those
// verses `gmap` lists how many reference words each displayed glyph item
// covers, excluding the trailing ayah-number glyph. All other verses are 1:1.
export const TASMEE_GMAP = {
  '2:181': [1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  '8:6': [1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1],
  '13:37': [1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  '37:130': [1, 1, 2],
}

function parseArgs(argv) {
  const args = {
    dir: path.join(ROOT, 'public/data'),
    reference: path.join(ROOT, 'scripts/data/tasmee-verses.json'),
    check: false,
  }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dir') args.dir = path.resolve(argv[++i])
    else if (a === '--reference') args.reference = path.resolve(argv[++i])
    else if (a === '--check') args.check = true
    else if (a === '--help' || a === '-h') {
      console.log('Augment page JSON with tasmee data. Options: --check, --dir DIR, --reference FILE')
      process.exit(0)
    } else throw new Error(`Unknown argument: ${a}`)
  }
  return args
}

function validateReferenceEntry(key, entry) {
  if (!entry || !Array.isArray(entry.w) || typeof entry.t !== 'string' || !Array.isArray(entry.b)) {
    throw new Error(`${key}: invalid reference entry`)
  }
  const n = entry.w.length
  if (entry.b.length !== n + 1) throw new Error(`${key}: bounds length ${entry.b.length} != ${n + 1}`)
  const tokens = Buffer.from(entry.t, 'base64')
  if (entry.b[0] !== 0 || entry.b[n] !== tokens.length) {
    throw new Error(`${key}: bounds do not span token stream (${tokens.length})`)
  }
  for (let i = 0; i < n; i++) {
    if (typeof entry.w[i] !== 'string' || !entry.w[i].length) {
      throw new Error(`${key}: word ${i} is empty`)
    }
    if (!(entry.b[i + 1] > entry.b[i])) throw new Error(`${key}: word ${i} has no tokens`)
  }
  for (const id of tokens) if (id > 250) throw new Error(`${key}: token id ${id} out of range`)
  if (entry.m) {
    for (const i of entry.m) {
      if (!Number.isInteger(i) || i < 0 || i >= n) throw new Error(`${key}: invalid mut index ${i}`)
    }
  }
}

function countGlyphWords(page) {
  const byVerse = new Map()
  for (const line of page.lines) {
    if (line.type !== 'words') continue
    for (const [key, glyphs] of line.runs) {
      if (!byVerse.has(key)) byVerse.set(key, [])
      byVerse.get(key).push(...glyphs)
    }
  }
  return byVerse
}

async function main() {
  const args = parseArgs(process.argv)
  const pagesDir = path.join(args.dir, 'pages')
  const manifestFile = path.join(args.dir, 'manifest.json')
  const ref = JSON.parse(await fs.readFile(args.reference, 'utf8'))
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'))

  let totalWords = 0
  let totalMutWords = 0
  let totalMutVerses = 0
  let totalBytes = 0
  const errors = []

  for (let p = 1; p <= TOTAL_PAGES; p++) {
    const file = path.join(pagesDir, `${p}.json`)
    const page = JSON.parse(await fs.readFile(file, 'utf8'))
    if (page.page !== p || !Array.isArray(page.lines)) throw new Error(`page ${p}: invalid page file`)

    const byVerse = countGlyphWords(page)
    const tasmee = {}
    for (const [key, glyphs] of byVerse) {
      const refEntry = ref[key]
      if (!refEntry) {
        errors.push(`page ${p}: verse ${key} not found in tasmee reference`)
        continue
      }
      const n = refEntry.w.length
      const gmap = TASMEE_GMAP[key] || null
      const expectedGlyphs = gmap ? gmap.length + 1 : n + 1
      if (glyphs.length !== expectedGlyphs) {
        errors.push(
          `page ${p}: verse ${key} has ${glyphs.length} glyph items, expected ${expectedGlyphs}`,
        )
        continue
      }
      if (gmap && gmap.reduce((a, b) => a + b, 0) !== n) {
        errors.push(`page ${p}: verse ${key} gmap sum != word count`)
      }
      const entry = {
        words: refEntry.w,
        tokens: refEntry.t,
        bounds: refEntry.b,
      }
      if (refEntry.m?.length) entry.mut = refEntry.m
      if (gmap) entry.gmap = gmap
      tasmee[key] = entry
      totalWords += n
      if (refEntry.m?.length) {
        totalMutWords += refEntry.m.length
        totalMutVerses++
      }
    }

    // Set field order so schemaVersion stays easy to spot.
    const { page: pageNum, ...rest } = page
    const next = { schemaVersion: SCHEMA_VERSION, page: pageNum, ...rest, tasmee }
    delete next.tasmeeVersion
    const payload = JSON.stringify(next) + '\n'
    const bytes = Buffer.byteLength(payload)
    totalBytes += bytes
    if (manifest.files?.[p]) manifest.files[p].bytes = bytes

    if (!args.check) await fs.writeFile(file, payload)
  }

  if (errors.length) {
    for (const e of errors.slice(0, 40)) console.error(`  - ${e}`)
    throw new Error(`${errors.length} page augmentation error(s)`)
  }

  const nextManifest = {
    ...manifest,
    schemaVersion: SCHEMA_VERSION,
    totalBytes,
    tasmee: {
      reference: 'scripts/data/tasmee-verses.json',
      verses: Object.keys(ref).length,
      words: totalWords,
      mutashabihVerses: totalMutVerses,
      mutashabihWords: totalMutWords,
    },
  }
  if (!args.check) {
    await fs.writeFile(manifestFile, JSON.stringify(nextManifest, null, 2) + '\n')
  }

  console.log(
    `Tasmee augmentation ${args.check ? 'verified' : 'written'}: ` +
      `${TOTAL_PAGES} pages, ${totalWords.toLocaleString()} words, ` +
      `${totalMutVerses} mutashabih verses (${totalMutWords} words), ` +
      `${(totalBytes / 1024).toFixed(1)} KB`,
  )
}

main().catch((err) => {
  console.error(`augment-pages failed: ${err.message}`)
  process.exit(1)
})
