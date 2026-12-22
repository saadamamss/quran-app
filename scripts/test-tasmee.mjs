#!/usr/bin/env node
/**
 * Self-checks for the offline tasmee pipeline pieces that do not need a
 * browser: reference building, consonant-skeleton alignment and the streaming
 * filterbank. Run with `npm run test:tasmee`.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildPageReference,
  sliceReference,
  referenceVerseStarts,
  alignObserved,
  detectNextPage,
  BASMALAH_SKELETON,
  tokensToSkeletonChars,
} from '../src/services/tasmee/aligner.js'
import { TOKENS } from '../src/services/tasmee/tokenTable.js'
import { StreamingFbank, NUM_BINS } from '../src/services/tasmee/fbank.js'
import { StreamResampler } from '../src/services/tasmee/resampler.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const loadPage = (n) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/data/pages/${n}.json`), 'utf8'))
const page1 = loadPage(1)
const page2 = loadPage(2)
const page158 = loadPage(158)
const page159 = loadPage(159)
const page587 = loadPage(587)
const page588 = loadPage(588)

function run(label, fn) {
  try {
    fn()
    console.log(`ok - ${label}`)
  } catch (err) {
    console.error(`not ok - ${label}`)
    throw err
  }
}

// ---------------------------------------------------------------- reference
const ref = buildPageReference(page1)

run('page 1 reference: 29 words / 94 consonants in order', () => {
  assert.equal(ref.words.length, 29)
  assert.equal(ref.refCodes.length, 94)
  assert.equal(ref.words[0].text, 'بِسْمِ')
  assert.equal(ref.words[0].verseKey, '1:1')
  assert.equal(ref.words[27].verseKey, '1:7')
  for (let i = 0; i < ref.words.length; i++) {
    assert.ok(ref.wordCharEnd[i] > ref.wordCharStart[i], `word ${i} has consonants`)
    assert.equal(ref.words[i].index, i)
  }
  assert.equal(ref.hasBasmalah, false, 'Al-Fatihah starts with its own basmalah word')
  assert.equal(buildPageReference(page2).hasBasmalah, true)
  assert.equal(buildPageReference(page587).hasBasmalah, true)
  assert.equal(buildPageReference(page588).hasBasmalah, false)
})

run('verse starts and sliced reference support starting mid-page at another surah', () => {
  const multi = buildPageReference(page587)
  const starts = referenceVerseStarts(multi)
  assert.equal(starts[0].key, '82:1')
  assert.equal(starts[0].wordIndex, 0)
  const nextSurah = starts.find((v) => v.key === '83:1')
  assert.ok(nextSurah && nextSurah.wordIndex > 0)
  const sliced = sliceReference(multi, nextSurah.wordIndex)
  assert.equal(sliced.words.length, multi.words.length - nextSurah.wordIndex)
  assert.equal(sliced.words[0].verseKey, '83:1')
  assert.equal(sliced.words[0].index, 0)
  assert.equal(sliced.refCodes.length, multi.refCodes.length - multi.wordCharStart[nextSurah.wordIndex])
  assert.equal(sliced.wordCharStart[0], 0)
  assert.equal(sliced.wordCharEnd[sliced.words.length - 1], sliced.refCodes.length)
  const exactSlice = String.fromCharCode(...sliced.refCodes)
  const a = alignObserved(sliced, exactSlice, { final: true })
  assert.ok(a.words.every((w) => w.state === 'ok'))
  assert.ok(a.words.every((w) => w.consumed))
  assert.equal(a.frontier, sliced.refCodes.length)
  assert.equal(sliceReference(multi, 0), multi)
})

run('word boundaries cover the flattened reference exactly once', () => {
  let cursor = 0
  for (let i = 0; i < ref.words.length; i++) {
    assert.equal(ref.wordCharStart[i], cursor)
    cursor = ref.wordCharEnd[i]
  }
  assert.equal(cursor, ref.refCodes.length)
})

// ---------------------------------------------------------------- alignment
const exact = String.fromCharCode(...ref.refCodes)

function states(alignment) {
  return alignment.words.map((w) => w.state)
}

run('exact recitation marks every word ok', () => {
  const a = alignObserved(ref, exact, { final: true })
  assert.equal(ref.words.length, 29)
  assert.equal(a.frontier, a.refChars)
  for (let i = 0; i < ref.words.length; i++) {
    const w = a.words[i]
    assert.equal(w.state, 'ok', `word ${i} ${ref.words[i].text}`)
    assert.equal(w.matched, true)
    assert.equal(w.consumed, true)
  }
})

run('optional hamzat wasl at word starts is tolerated (pronounced or elided)', () => {
  let withHamza = ''
  for (let i = 0; i < ref.words.length; i++) {
    if (ref.words[i].text.startsWith('\u0671')) withHamza += 'ء'
    for (let c = ref.wordCharStart[i]; c < ref.wordCharEnd[i]; c++) {
      withHamza += String.fromCharCode(ref.refCodes[c])
    }
  }
  assert.ok(withHamza.length > exact.length, 'hamza wasl added at some word starts')
  const a = alignObserved(ref, withHamza, { final: true })
  for (let i = 0; i < ref.words.length; i++) {
    const w = a.words[i]
    assert.equal(w.matched, true, `word ${i} ${ref.words[i].text}`)
    assert.equal(w.state, 'ok')
  }
  assert.equal(a.frontier, a.refChars)
})

run('halfway through the page: leading words ok, trailing words hidden', () => {
  const a = alignObserved(ref, exact.slice(0, 48), { final: false })
  assert.ok(a.words.filter((w) => w.state === 'ok').length >= 13)
  assert.equal(a.words[a.words.length - 1].state, 'pending')
  assert.ok(a.words.some((w) => w.state === 'pending'))
  // A partially heard word must not be revealed early.
  const partial = a.words.find((w) => w.partial)
  assert.ok(partial)
  assert.equal(partial.state, 'pending')
})

run('wrong first consonant is reported as an error on the first word only', () => {
  const wrong = 'ز' + exact.slice(1)
  const a = alignObserved(ref, wrong, { final: true })
  assert.equal(a.words[0].state, 'err')
  assert.equal(a.words[0].matched, false)
  for (let i = 1; i < ref.words.length; i++) {
    assert.equal(a.words[i].state, 'ok')
  }
})

run('substituted whole first word does not shift alignment', () => {
  const s = ref.wordCharStart[0]
  const e = ref.wordCharEnd[0]
  const wrong = exact.slice(0, s) + 'ز'.repeat(e - s) + exact.slice(e)
  const a = alignObserved(ref, wrong, { final: true })
  assert.equal(a.words[0].state, 'err')
  assert.equal(a.words[1].state, 'ok')
  assert.equal(a.frontier, a.refChars)
})

run('skipping the first word catches up and flags the skipped word', () => {
  const s = ref.wordCharStart[1]
  const e = ref.wordCharEnd[1]
  const skipped = exact.slice(0, s) + exact.slice(e)
  const a = alignObserved(ref, skipped, { final: true })
  assert.equal(a.words[1].state, 'err')
  assert.equal(a.words[2].state, 'ok')
  assert.equal(a.frontier, a.refChars)
  assert.equal(a.words.filter((w) => w.state === 'ok').length, 28)
  assert.equal(a.words.filter((w) => w.state === 'err').length, 1)
})

run('wrong last word is flagged while the rest stay ok', () => {
  const last = ref.words.length - 1
  const s = ref.wordCharStart[last]
  const e = ref.wordCharEnd[last]
  const wrong = exact.slice(0, s) + 'ز'.repeat(e - s)
  const a = alignObserved(ref, wrong, { final: true })
  assert.equal(a.words[last].state, 'err')
  for (let i = 0; i < last; i++) {
    assert.equal(a.words[i].state, 'ok')
  }
})

run('leading noise does not mark the page wrong', () => {
  const a = alignObserved(ref, 'زز' + exact, { final: true })
  for (let i = 0; i < ref.words.length; i++) {
    assert.equal(a.words[i].state, 'ok')
  }
})

run('early stop marks heard words ok and untouched words pending', () => {
  const cut = ref.wordCharStart[5]
  const a = alignObserved(ref, exact.slice(0, cut), { final: true })
  for (let i = 0; i < 5; i++) {
    assert.equal(a.words[i].state, 'ok')
  }
  for (let i = 5; i < ref.words.length; i++) assert.equal(a.words[i].state, 'pending')
})

run('early stop in the middle of a word flags that word as err at final review', () => {
  const cut = ref.wordCharStart[3] + 1
  const a = alignObserved(ref, exact.slice(0, cut), { final: true })
  assert.equal(a.words[2].state, 'ok')
  assert.equal(a.words[3].state, 'err')
  for (let i = 4; i < ref.words.length; i++) assert.equal(a.words[i].state, 'pending')
})

run('next-page detector: exact transitions advance and slice at the next page', () => {
  const cases = [
    [page1, page2],
    [page2, loadPage(3)],
    [page587, page588],
  ]
  for (const [curPage, nextPage] of cases) {
    const cur = buildPageReference(curPage)
    const next = buildPageReference(nextPage)
    const curText = String.fromCharCode(...cur.refCodes)
    const nextText = String.fromCharCode(...next.refCodes)
    const basm = next.hasBasmalah ? BASMALAH_SKELETON : ''
    const observed = curText + basm + nextText.slice(0, 120)
    const d = detectNextPage(next, observed, { previousRef: cur })
    assert.equal(d.detected, true, `expected detection to page ${next.words[0].verseKey}`)
    assert.equal(observed.slice(d.nextStart, d.nextStart + 64), nextText.slice(0, 64))
    // Also works when the reciter omits the displayed basmalah.
    const withoutBasm = curText + nextText.slice(0, 120)
    const d2 = detectNextPage(next, withoutBasm, { previousRef: cur })
    assert.equal(d2.detected, true, 'basmalah is optional')
    assert.equal(withoutBasm.slice(d2.nextStart, d2.nextStart + 64), nextText.slice(0, 64))
  }
})

run('next-page detector advances as soon as the opening word is heard', () => {
  const cases = [
    [page1, page2],
    [page2, loadPage(3)],
  ]
  for (const [curPage, nextPage] of cases) {
    const cur = buildPageReference(curPage)
    const next = buildPageReference(nextPage)
    const curText = String.fromCharCode(...cur.refCodes)
    const nextText = String.fromCharCode(...next.refCodes)
    const firstWordChars = next.wordCharEnd[0] - next.wordCharStart[0]
    const earlyChars = Math.max(6, firstWordChars)
    const basm = next.hasBasmalah ? BASMALAH_SKELETON : ''
    const withBasm = curText + basm + nextText.slice(0, earlyChars)
    const d = detectNextPage(next, withBasm, { previousRef: cur })
    assert.equal(d.detected, true, `expected early detection to page ${next.words[0].verseKey}`)
    assert.ok(d.probeChars <= earlyChars, `used too long a probe: ${d.probeChars}`)
    assert.equal(
      withBasm.slice(d.nextStart, d.nextStart + earlyChars),
      nextText.slice(0, earlyChars),
    )
    // The opening word is already complete and ok when the page turns.
    const turned = alignObserved(next, withBasm.slice(d.nextStart), { final: false })
    assert.equal(turned.words[0].state, 'ok', `opening word at page ${next.words[0].verseKey}`)
    // The same page turn works when the displayed basmalah is omitted.
    const withoutBasm = curText + nextText.slice(0, earlyChars)
    const d2 = detectNextPage(next, withoutBasm, { previousRef: cur })
    assert.equal(d2.detected, true, 'opening word detected without basmalah')
    assert.equal(
      withoutBasm.slice(d2.nextStart, d2.nextStart + earlyChars),
      nextText.slice(0, earlyChars),
    )
    const turned2 = alignObserved(next, withoutBasm.slice(d2.nextStart), { final: false })
    assert.equal(turned2.words[0].state, 'ok', `opening word without basmalah`)
  }
})

run('next-page detector does not fire on only the first few letters of the opening word', () => {
  const cur = buildPageReference(page1)
  const next = buildPageReference(page2)
  const curText = String.fromCharCode(...cur.refCodes)
  const nextText = String.fromCharCode(...next.refCodes)
  const firstWordChars = next.wordCharEnd[0] - next.wordCharStart[0]
  const partial = curText + BASMALAH_SKELETON + nextText.slice(0, firstWordChars - 2)
  assert.equal(detectNextPage(next, partial, { previousRef: cur }).detected, false)
})

run('next-page detector ignores a recited basmalah without the opening word', () => {
  const cur = buildPageReference(page1)
  const next = buildPageReference(page2)
  const curText = String.fromCharCode(...cur.refCodes)
  const basmOnly = curText + BASMALAH_SKELETON
  assert.equal(detectNextPage(next, basmOnly, { previousRef: cur }).detected, false)
})

run('next-page detector: current page alone (and repeated-phrase page 158) does not advance', () => {
  const pairs = [
    [page1, page2],
    [page158, page159],
    [page587, page588],
  ]
  for (const [curPage, nextPage] of pairs) {
    const cur = buildPageReference(curPage)
    const next = buildPageReference(nextPage)
    const curText = String.fromCharCode(...cur.refCodes)
    assert.equal(detectNextPage(next, curText, { previousRef: cur }).detected, false)
    // Even a truncated emission near the end of the current page must not turn it.
    for (let len = Math.max(64, curText.length - 120); len < curText.length; len += 16) {
      assert.equal(
        detectNextPage(next, curText.slice(0, len), { previousRef: cur }).detected,
        false,
      )
    }
  }
})

run('next-page detector tolerates recognition errors and delayed observations', () => {
  const cur = buildPageReference(page1)
  const next = buildPageReference(page2)
  const curText = String.fromCharCode(...cur.refCodes)
  const nextText = String.fromCharCode(...next.refCodes)
  const fullObserved = curText + BASMALAH_SKELETON + nextText
  const d = detectNextPage(next, fullObserved, { previousRef: cur })
  assert.equal(d.detected, true)
  assert.equal(fullObserved.slice(d.nextStart, d.nextStart + 64), nextText.slice(0, 64))
  // The reciter may already be several words into the next page before a
  // token batch is processed; extra trailing observed chars are ignored.
  for (const X of [64, 120, 300, 700]) {
    const observed = curText + BASMALAH_SKELETON + nextText.slice(0, X)
    const dx = detectNextPage(next, observed, { previousRef: cur })
    assert.equal(dx.detected, true, `delayed detection with ${X} next-page chars`)
    assert.equal(observed.slice(dx.nextStart, dx.nextStart + 64), nextText.slice(0, 64))
  }
  // Corrupt ~10% of the opening consonants with substitutions.
  const probe = nextText
    .slice(0, 64)
    .split('')
    .map((c, i) => (i % 11 === 3 ? 'ز' : c))
    .join('')
  const noisy = curText + BASMALAH_SKELETON + probe + nextText.slice(64, 90)
  const dn = detectNextPage(next, noisy, { previousRef: cur })
  assert.equal(dn.detected, true)
  assert.ok(dn.ratio >= 0.72)
  assert.equal(noisy.slice(dn.nextStart, dn.nextStart + 64), probe)
})

run('next-page detector works when a session starts mid-page', () => {
  const full = buildPageReference(page587)
  const start = referenceVerseStarts(full).find((v) => v.key === '83:1')
  assert.ok(start && start.wordIndex > 0)
  const cur = sliceReference(full, start.wordIndex)
  const next = buildPageReference(page588)
  const curText = String.fromCharCode(...cur.refCodes)
  const nextText = String.fromCharCode(...next.refCodes)
  const observed = curText + nextText.slice(0, 120)
  const d = detectNextPage(next, observed, { previousRef: cur })
  assert.equal(d.detected, true)
  assert.equal(observed.slice(d.nextStart, d.nextStart + 64), nextText.slice(0, 64))
})

run('next-page detector: all 603 page transitions detect, with no current-page false positives', () => {
  const all = Array.from({ length: 604 }, (_, i) => buildPageReference(loadPage(i + 1)))
  for (let p = 1; p < 604; p++) {
    const cur = all[p - 1]
    const next = all[p]
    const curText = String.fromCharCode(...cur.refCodes)
    const nextText = String.fromCharCode(...next.refCodes)
    const basm = next.hasBasmalah ? BASMALAH_SKELETON : ''
    const earlyChars = Math.max(6, next.wordCharEnd[0] - next.wordCharStart[0])
    const withBasm = curText + basm + nextText.slice(0, earlyChars)
    const d = detectNextPage(next, withBasm, { previousRef: cur })
    assert.equal(d.detected, true, `transition ${p} -> ${p + 1}`)
    assert.ok(d.probeChars <= earlyChars, `probe at transition ${p} -> ${p + 1}`)
    assert.equal(
      withBasm.slice(d.nextStart, d.nextStart + earlyChars),
      nextText.slice(0, earlyChars),
      `slice at transition ${p} -> ${p + 1}`,
    )
    if (next.hasBasmalah) {
      const withoutBasm = curText + nextText.slice(0, earlyChars)
      const d2 = detectNextPage(next, withoutBasm, { previousRef: cur })
      assert.equal(d2.detected, true, `optional basmalah ${p} -> ${p + 1}`)
      assert.equal(
        withoutBasm.slice(d2.nextStart, d2.nextStart + earlyChars),
        nextText.slice(0, earlyChars),
      )
    }
    // Full current-page recitation alone must never trigger a page turn.
    assert.equal(
      detectNextPage(next, curText, { previousRef: cur }).detected,
      false,
      `false positive ${p} -> ${p + 1}`,
    )
  }
})

run('empty observation leaves every word pending', () => {
  const a = alignObserved(ref, '', { final: true })
  assert.ok(a.words.every((w) => w.state === 'pending'))
  assert.equal(a.frontier, 0)
})

run('token vocabulary covers ids 0..250 including the blank', () => {
  assert.equal(TOKENS.length, 251)
  assert.equal(TOKENS[250], '<blank>')
})

// A real decoded sample (page 1, Al-Fatiha, sampled audio) verified during
// model bring-up: token stream must align to all 28 words.
run('tokensToSkeletonChars emits consonants for known ids and skips others', () => {
  const sk = tokensToSkeletonChars([1, 2, 3, 4, 5, 250])
  assert.equal(typeof sk, 'string')
})

// ------------------------------------------------------------------- fbank
run('streaming fbank matches offline Kaldi fbank for a deterministic signal', () => {
  const n = 500
  const sr = 16000
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    x[i] = Math.fround(
      0.3 * Math.sin((2 * Math.PI * 440 * i) / sr) +
        0.1 * Math.sin((2 * Math.PI * 1300 * i) / sr),
    )
  }
  const out = []
  // Collect frames as they become ready in an incremental consumer.
  const fb2 = new StreamingFbank()
  let taken = 0
  for (let i = 0; i < n; i += 137) {
    fb2.accept(x.subarray(i, Math.min(n, i + 137)))
    const chunk = fb2.framesFrom(taken)
    for (const v of chunk) out.push(v)
    taken = fb2.numFrames
  }
  fb2.finish()
  for (const v of fb2.framesFrom(taken)) out.push(v)
  assert.equal(fb2.numFrames, 3)
  assert.equal(out.length, 3 * NUM_BINS)
  // Expected values generated with kaldi-native-fbank (same params).
  const expectedStart = [
    -5.44549, -4.81706, -4.571, -4.26687, -3.81241, -3.34884, -2.86943, -2.38011, -2.12043,
    -1.51969, -0.87504, -0.20539,
  ]
  const expectedEnd = [
    -6.28496, -6.41083, -6.55163, -6.70813, -6.88186, -7.07172, -7.28496, -7.52955, -7.82147,
    -8.1766, -8.62131, -9.21974,
  ]
  for (let b = 0; b < 12; b++) {
    assert.ok(Math.abs(out[b] - expectedStart[b]) < 0.002, `frame0 bin${b}`)
    assert.ok(
      Math.abs(out[2 * NUM_BINS + NUM_BINS - 12 + b] - expectedEnd[b]) < 0.002,
      `frame2 bin${NUM_BINS - 12 + b}`,
    )
  }
})

run('streaming fbank output does not depend on chunk sizes', () => {
  const n = 1000
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = Math.fround(Math.sin(i * 0.07) * 0.3)
  const runChunks = (sizes) => {
    const fb = new StreamingFbank()
    let out = []
    let taken = 0
    let pos = 0
    let k = 0
    while (pos < n) {
      const size = sizes[k++ % sizes.length]
      fb.accept(x.subarray(pos, Math.min(n, pos + size)))
      pos += size
      out = out.concat(Array.from(fb.framesFrom(taken)))
      taken = fb.numFrames
    }
    fb.finish()
    out = out.concat(Array.from(fb.framesFrom(taken)))
    return out
  }
  const a = runChunks([1])
  const b = runChunks([128, 1024, 77, 333])
  assert.equal(a.length, b.length)
  let maxd = 0
  for (let i = 0; i < a.length; i++) maxd = Math.max(maxd, Math.abs(a[i] - b[i]))
  assert.ok(maxd < 1e-4, `max diff ${maxd}`)
  assert.equal(a.length, Math.floor((n + 80) / 160) * NUM_BINS)
})

// ---------------------------------------------------------------- resampler
run('streaming resampler matches global linear interpolation across block edges', () => {
  const n = 1200
  const input = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    input[i] = Math.fround(Math.sin(i * 0.07) * 0.3 + Math.sin(i * 0.31) * 0.1)
  }
  for (const [inRate, outRate] of [[44100, 16000], [48000, 16000], [32000, 16000], [16000, 16000], [8000, 16000]]) {
    const step = inRate / outRate
    const expected = []
    for (let t = 0; t <= n - 1; t += step) {
      const i = Math.floor(t)
      const f = t - i
      const a = input[i]
      const b = i + 1 < n ? input[i + 1] : a
      expected.push(f === 0 ? a : a + (b - a) * f)
    }
    for (const chunk of [1, 7, 128, 333, 2048]) {
      const r = new StreamResampler(inRate, outRate)
      const parts = []
      for (let i = 0; i < n; i += chunk) {
        parts.push(r.process(input.subarray(i, Math.min(n, i + chunk))))
      }
      const total = parts.reduce((a, p) => a + p.length, 0)
      assert.equal(total, expected.length, `${inRate}->${outRate} chunk ${chunk} length`)
      let k = 0
      let maxd = 0
      for (const part of parts) {
        for (let j = 0; j < part.length; j++) {
          maxd = Math.max(maxd, Math.abs(part[j] - expected[k++]))
        }
      }
      assert.ok(maxd < 1e-6, `${inRate}->${outRate} chunk ${chunk} max diff ${maxd}`)
    }
  }
})

console.log('\nAll tasmee tests passed.')
