#!/usr/bin/env node
/**
 * Pack the per-page Mushaf resources into a small number of bundles.
 *
 * The reader needs two ~equal-sized files per page: the page font
 * (`public/fonts/p{N}.woff2`, ~78 KB) and the page JSON
 * (`public/data/pages/{N}.json`, schema v2 ~5.7 KB avg incl. tasmee tokens). Fetching
 * 604 × 2 files at first launch means hundreds of requests; packing 13 pages into
 * each bundle reduces that to 47 requests (~1 MB each, ~49 MB total) with the same bytes.
 *
 * Output: `public/font-bundles/b1.bin … b47.bin` (gitignored, generated on
 * `predev` / `prebuild`). Format (little-endian):
 *
 *   magic     4 bytes  "QFB2"
 *   version   uint32   format version (must match PACK_VERSION on the client)
 *   count     uint32   number of entries
 *   entries × count:
 *     page    uint16
 *     jsonLen uint32
 *     fontLen uint32       (10-byte entry header)
 *     json    jsonLen bytes (UTF-8, minified page JSON)
 *     font    fontLen bytes (woff2)
 *
 * Usage:
 *   node scripts/pack-resources.mjs
 *   node scripts/pack-resources.mjs --check   (verify only, no writes)
 *   node scripts/pack-resources.mjs --force   (rebuild even when up to date)
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const TOTAL_PAGES = 604
const PAGES_PER_BUNDLE = 13
const BUNDLE_FORMAT_VERSION = 2
const MAGIC = 'QFB2'

const FONTS_DIR = path.join(ROOT, 'public/fonts')
const PAGES_DIR = path.join(ROOT, 'public/data/pages')
const OUT_DIR = path.join(ROOT, 'public/font-bundles')

const args = new Set(process.argv.slice(2))
const checkOnly = args.has('--check')
const force = args.has('--force')
if (args.has('--help') || args.has('-h')) {
  console.log('Pack page fonts + page JSON into 47 bundles. Options: --check, --force')
  process.exit(0)
}
for (const a of args) {
  if (a !== '--check' && a !== '--force') throw new Error(`Unknown argument: ${a}`)
}

const bundleCount = Math.ceil(TOTAL_PAGES / PAGES_PER_BUNDLE)

function bundlePath(index) {
  return path.join(OUT_DIR, `b${index + 1}.bin`)
}

function buildBundle(pageNumbers, entries) {
  const headerBytes = 12 + entries.length * 10
  const bodyBytes = entries.reduce((sum, e) => sum + e.json.length + e.font.length, 0)
  const out = new Uint8Array(headerBytes + bodyBytes)
  const view = new DataView(out.buffer)
  const encoder = new TextEncoder()

  out.set(encoder.encode(MAGIC), 0)
  view.setUint32(4, BUNDLE_FORMAT_VERSION, true)
  view.setUint32(8, entries.length, true)

  let offset = 12
  for (let i = 0; i < entries.length; i++) {
    const { page, json, font } = entries[i]
    if (page !== pageNumbers[i]) throw new Error(`Entry/page mismatch in bundle`)
    view.setUint16(offset, page, true)
    view.setUint32(offset + 2, json.length, true)
    view.setUint32(offset + 6, font.length, true)
    offset += 10
    out.set(json, offset)
    offset += json.length
    out.set(font, offset)
    offset += font.length
  }
  if (offset !== out.length) throw new Error('Bundle size calculation mismatch')
  return out
}

async function readPage(page) {
  const [jsonRaw, fontRaw] = await Promise.all([
    fs.readFile(path.join(PAGES_DIR, `${page}.json`)),
    fs.readFile(path.join(FONTS_DIR, `p${page}.woff2`)),
  ])
  const data = JSON.parse(jsonRaw.toString('utf8'))
  if (data?.page !== page || data.schemaVersion !== 2 || !Array.isArray(data.lines) || !data.tasmee) {
    throw new Error(`public/data/pages/${page}.json is invalid`)
  }
  if (fontRaw.length < 4) throw new Error(`public/fonts/p${page}.woff2 is empty`)
  return { page, json: new Uint8Array(jsonRaw), font: new Uint8Array(fontRaw) }
}

async function main() {
  const started = Date.now()
  if (!checkOnly) await fs.mkdir(OUT_DIR, { recursive: true })

  let totalBytes = 0
  let rebuilt = 0
  let reused = 0
  for (let index = 0; index < bundleCount; index++) {
    const first = index * PAGES_PER_BUNDLE + 1
    const last = Math.min(TOTAL_PAGES, first + PAGES_PER_BUNDLE - 1)
    const pageNumbers = Array.from({ length: last - first + 1 }, (_, i) => first + i)
    const target = bundlePath(index)

    if (checkOnly) {
      const stat = await fs.stat(target).catch(() => null)
      if (!stat) throw new Error(`Missing bundle: ${target} (run without --check)`)
      totalBytes += stat.size
      continue
    }

    const targetStat = await fs.stat(target).catch(() => null)
    if (targetStat && !force) {
      const sources = pageNumbers.flatMap((page) => [
        path.join(PAGES_DIR, `${page}.json`),
        path.join(FONTS_DIR, `p${page}.woff2`),
      ])
      const stats = await Promise.all(sources.map((file) => fs.stat(file)))
      const newest = Math.max(...stats.map((s) => s.mtimeMs))
      if (targetStat.mtimeMs >= newest) {
        reused++
        totalBytes += targetStat.size
        continue
      }
    }

    const entries = await Promise.all(pageNumbers.map(readPage))
    const bundle = buildBundle(pageNumbers, entries)
    const temp = `${target}.tmp`
    await fs.writeFile(temp, bundle)
    await fs.rename(temp, target)
    rebuilt++
    totalBytes += bundle.length
  }

  // Remove stale bundles if the page count / grouping ever shrinks.
  if (!checkOnly) {
    const files = await fs.readdir(OUT_DIR).catch(() => [])
    const valid = new Set(Array.from({ length: bundleCount }, (_, i) => `b${i + 1}.bin`))
    for (const file of files) {
      if (/^b\d+\.bin(\.tmp)?$/.test(file) && !valid.has(file)) {
        await fs.rm(path.join(OUT_DIR, file), { force: true })
      }
    }
  }

  const mb = (totalBytes / 1048576).toFixed(1)
  const detail = checkOnly ? 'verified' : `written (${rebuilt} rebuilt, ${reused} reused)`
  console.log(
    `Font/page bundles ${detail}: ${bundleCount} bundles, ` +
      `${TOTAL_PAGES} pages, ${mb} MB in ${Date.now() - started} ms → ${path.relative(ROOT, OUT_DIR)}/`,
  )
}

main().catch((err) => {
  console.error(`pack-resources failed: ${err.message}`)
  process.exit(1)
})
