/**
 * Reference builder + streaming alignment for tasmee (recitation verification).
 *
 * The acoustic model produces a stream of phoneme tokens. We compare the
 * consonant skeleton of the emitted tokens with the consonant skeleton of the
 * page's reference tokens using a semi-global alignment (reference suffix may
 * remain unattempted, observed tokens must be explained). Each reference
 * consonant is mapped to its word, giving progressive word verdicts:
 *   pending / ok / err
 *
 * References can be probed against the end of the observed stream so a
 * continuous session can detect when the reciter starts the following page
 * and switch to it.
 *
 * This is an approximate learning aid, not a graded hifz exam.
 */
import { TOKENS, BLANK_ID } from './tokenTable.js'
import { TOKEN_SKELETONS } from './skeleton.js'

export { BLANK_ID }

// Scores x10: match +20, substitution -10, deletion -10, insertion -5, plus
// +6 for every consumed reference consonant so a wrong spoken consonant is
// treated as a substitution (error) instead of ignored noise.
const MATCH_STEP = 26
const SUB_STEP = -4
const DEL_STEP = -4
const INS_STEP = -5
const NEG_INF = -1e9

// Consonant skeleton of "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ" as it appears in
// the page 1 reference (1:1). Shown at the top of a surah-starting page but
// intentionally not part of that page's tasmee reference.
export const BASMALAH_SKELETON = 'بسملهرحمنرحم'

export function decodeBase64Bytes(str) {
  if (typeof atob === 'function') {
    const bin = atob(str)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  }
  return new Uint8Array(Buffer.from(str, 'base64'))
}

/** Collect the verse keys of a page in reading order. */
export function pageVerseOrder(page) {
  const order = []
  const seen = new Set()
  for (const line of page.lines || []) {
    if (line.type !== 'words') continue
    for (const [key] of line.runs) {
      if (!seen.has(key)) {
        seen.add(key)
        order.push(key)
      }
    }
  }
  return order
}

/** True when the page opens with a basmalah line before its first words. */
function hasLeadingBasmalah(page) {
  for (const line of page.lines || []) {
    if (line.type === 'words') return false
    if (line.type === 'basmalah') return true
  }
  return false
}

/**
 * Build the flattened reference for one page.
 * @param {object} page schemaVersion 2 page object with `tasmee`
 */
export function buildPageReference(page) {
  const order = pageVerseOrder(page)
  const words = []
  const refCodes = []
  const wordCharStart = []
  const wordCharEnd = []
  const hasBasmalah = hasLeadingBasmalah(page)

  for (const key of order) {
    const entry = page.tasmee?.[key]
    if (!entry) continue
    const tokenBytes = decodeBase64Bytes(entry.tokens)
    const bounds = entry.bounds
    for (let wi = 0; wi < entry.words.length; wi++) {
      const wordIndex = words.length
      const text = entry.words[wi]
      const wordCodes = []
      for (let ti = bounds[wi]; ti < bounds[wi + 1]; ti++) {
        const sk = TOKEN_SKELETONS[tokenBytes[ti]] || ''
        for (let k = 0; k < sk.length; k++) wordCodes.push(sk.charCodeAt(k))
      }
      // Hamzat wasl (U+0671, ٱ) is pronounced at the start of an utterance but
      // elided when connected to the previous word. Reference tokens include
      // it on some words while a connected recitation (and the acoustic model)
      // may omit it, so don't require it for words that start with ٱ. An
      // observed hamza there is simply treated as an insertion.
      if (text.startsWith('\u0671') && wordCodes.length && wordCodes[0] === 'ء'.charCodeAt(0)) {
        wordCodes.shift()
      }
      const cs = refCodes.length
      for (const code of wordCodes) refCodes.push(code)
      const ce = refCodes.length
      words.push({
        index: wordIndex,
        verseKey: key,
        verseWordIndex: wi,
        text,
      })
      wordCharStart.push(cs)
      wordCharEnd.push(ce)
    }
  }

  return {
    words,
    refCodes: Uint16Array.from(refCodes),
    wordCharStart: Int32Array.from(wordCharStart),
    wordCharEnd: Int32Array.from(wordCharEnd),
    hasBasmalah,
  }
}

/**
 * Slice a page reference so a tasmee session can begin at an arbitrary word
 * (for example the first verse of a surah that starts near the bottom of a
 * page). The returned reference has the same shape as buildPageReference().
 */
export function sliceReference(ref, startWord = 0) {
  const start = Math.max(0, Math.min(ref.words.length, Math.floor(startWord) || 0))
  if (start === 0) return ref

  const charStart = ref.wordCharStart[start]
  const words = ref.words.slice(start).map((word, index) => ({ ...word, index }))
  const wordCharStart = new Int32Array(words.length)
  const wordCharEnd = new Int32Array(words.length)
  for (let i = 0; i < words.length; i++) {
    wordCharStart[i] = ref.wordCharStart[start + i] - charStart
    wordCharEnd[i] = ref.wordCharEnd[start + i] - charStart
  }
  return {
    words,
    refCodes: ref.refCodes.slice(charStart),
    wordCharStart,
    wordCharEnd,
    // A slice starting later on the page no longer begins at the basmalah.
    hasBasmalah: false,
  }
}

/** List the first reference word of every verse on a page, in reading order. */
export function referenceVerseStarts(ref) {
  const starts = []
  let lastKey = null
  for (let i = 0; i < ref.words.length; i++) {
    const word = ref.words[i]
    if (word.verseKey === lastKey) continue
    starts.push({ key: word.verseKey, wordIndex: i, text: word.text })
    lastKey = word.verseKey
  }
  return starts
}

/** Convert raw model token ids to the consonant character stream. */
export function tokensToSkeletonChars(tokenIds) {
  let out = ''
  for (const id of tokenIds) {
    const sk = TOKEN_SKELETONS[id]
    if (sk) out += sk
  }
  return out
}

/**
 * Align an observed consonant stream to the reference.
 *
 * @param {ReturnType<typeof buildPageReference>} ref
 * @param {string} observed consonant chars emitted by the model so far
 * @param {{ final?: boolean }} [options]
 * @returns {{
 *   words: { state: 'pending'|'ok'|'err', matched: boolean,
 *            partial: boolean, consumed: boolean }[],
 *   frontier: number, score: number, refChars: number, observedChars: number
 * }}
 */
export function alignObserved(ref, observed, { final = false } = {}) {
  const M = ref.refCodes.length
  const N = observed.length
  const W = M + 1
  const refCodes = ref.refCodes
  const obsCodes = new Uint16Array(N)
  for (let i = 0; i < N; i++) obsCodes[i] = observed.charCodeAt(i)

  const dir = new Uint8Array((N + 1) * W)
  let prev = new Int32Array(W)
  let cur = new Int32Array(W)

  // Row 0: every reference consonant deleted (with the consumed-ref bonus).
  for (let j = 0; j < W; j++) {
    prev[j] = j * DEL_STEP
    dir[j] = 2
  }

  for (let i = 1; i <= N; i++) {
    cur[0] = i * INS_STEP
    dir[i * W] = 1
    const oc = obsCodes[i - 1]
    let left = cur[0]
    const base = i * W
    for (let j = 1; j <= M; j++) {
      // Delete a reference consonant (skip forward in the reference).
      let best = left + DEL_STEP
      let d = 2
      // Insert an observed consonant (noise / extra recitation).
      const up = prev[j] + INS_STEP
      if (up > best) {
        best = up
        d = 1
      }
      // Match or substitute one observed/reference consonant.
      const diag = prev[j - 1] + (oc === refCodes[j - 1] ? MATCH_STEP : SUB_STEP)
      if (diag >= best) {
        best = diag
        d = 0
      }
      cur[j] = best
      left = best
      dir[base + j] = d
    }
    const tmp = prev
    prev = cur
    cur = tmp
  }

  // End at the reference prefix that best explains all observed consonants.
  let jEnd = 0
  let bestScore = prev[0]
  for (let j = 1; j <= M; j++) {
    if (prev[j] > bestScore) {
      bestScore = prev[j]
      jEnd = j
    }
  }

  // Trace back. states: -1 unconsumed, 0 match, 1 substitution, 2 deletion.
  const states = new Int8Array(M).fill(-1)
  let i = N
  let j = jEnd
  while (j > 0) {
    const d = dir[i * W + j]
    if (d === 0) {
      states[j - 1] = obsCodes[i - 1] === refCodes[j - 1] ? 0 : 1
      i--
      j--
    } else if (d === 2) {
      states[j - 1] = 2
      j--
    } else {
      i--
    }
  }

  // Fold character states into per-word verdicts.
  const wordResults = new Array(ref.words.length)
  for (let wi = 0; wi < ref.words.length; wi++) {
    const cs = ref.wordCharStart[wi]
    const ce = ref.wordCharEnd[wi]
    let match = 0
    let sub = 0
    let del = 0
    for (let c = cs; c < ce; c++) {
      const st = states[c]
      if (st === 0) match++
      else if (st === 1) sub++
      else if (st === 2) del++
    }
    const total = ce - cs
    const consumed = match + sub + del
    let state
    let matched = false
    let partial = false
    if (total === 0 || consumed === 0) {
      state = 'pending'
    } else if (consumed < total) {
      partial = true
      state = final ? 'err' : 'pending'
    } else {
      matched = sub === 0 && del === 0
      state = matched ? 'ok' : 'err'
    }
    wordResults[wi] = {
      state,
      matched,
      partial,
      consumed: consumed === total && total > 0,
    }
  }

  return {
    words: wordResults,
    frontier: jEnd,
    score: bestScore,
    refChars: M,
    observedChars: N,
  }
}

// ------------------------------------------------------- next-page detector

/**
 * Align a probe anchored at its first consonant against the observed stream.
 * Leading observed consonants are free to skip (so the probe can start
 * anywhere in the recitation tail), trailing consonants after the probe are
 * ignored, and reference deletions are only allowed after the first
 * consonant. Returns the best-scoring endpoint with at least `minEnd`
 * reference consonants covered.
 */
function alignAnchored(refText, observed, boundary = 0, minEnd = 1) {
  const M = refText.length
  const N = observed.length
  const W = M + 1
  const refCodes = new Uint16Array(M)
  for (let j = 0; j < M; j++) refCodes[j] = refText.charCodeAt(j)
  const obsCodes = new Uint16Array(N)
  for (let i = 0; i < N; i++) obsCodes[i] = observed.charCodeAt(i)

  const dir = new Int8Array((N + 1) * W)
  let prev = new Int32Array(W).fill(NEG_INF)
  let cur = new Int32Array(W)
  prev[0] = 0

  let bestI = 0
  let bestJ = 0
  let bestScore = NEG_INF
  const floorEnd = Math.max(1, Math.min(M, minEnd))

  for (let i = 1; i <= N; i++) {
    // Not started yet: skipping observed noise is free.
    cur[0] = 0
    dir[i * W] = 1
    const oc = obsCodes[i - 1]
    const base = i * W
    for (let j = 1; j <= M; j++) {
      let best = NEG_INF
      let d = 0
      if (prev[j - 1] > NEG_INF / 2) {
        const sc = prev[j - 1] + (oc === refCodes[j - 1] ? MATCH_STEP : SUB_STEP)
        if (sc > best) {
          best = sc
          d = 0
        }
      }
      if (prev[j] > NEG_INF / 2) {
        const sc = prev[j] + INS_STEP
        if (sc > best) {
          best = sc
          d = 1
        }
      }
      // Never delete the first reference consonant before matching starts.
      if (j >= 2 && cur[j - 1] > NEG_INF / 2) {
        const sc = cur[j - 1] + DEL_STEP
        if (sc > best) {
          best = sc
          d = 2
        }
      }
      cur[j] = best
      dir[base + j] = d
      if (j >= floorEnd && best > bestScore) {
        bestScore = best
        bestI = i
        bestJ = j
      }
    }
    const tmp = prev
    prev = cur
    cur = tmp
  }

  const states = new Int8Array(M).fill(-1)
  if (bestI === 0 || bestJ === 0 || bestScore <= NEG_INF / 2) {
    return {
      jEnd: 0,
      score: 0,
      states,
      boundaryObserved: null,
      startObs: null,
    }
  }

  const jEnd = bestJ
  let i = bestI
  let j = jEnd
  let boundaryObserved = boundary > 0 && jEnd === boundary ? i : null
  while (j > 0 && i >= 0) {
    const d = dir[i * W + j]
    if (d === 0) {
      states[j - 1] = obsCodes[i - 1] === refCodes[j - 1] ? 0 : 1
      i--
      j--
    } else if (d === 2) {
      states[j - 1] = 2
      j--
    } else {
      i--
    }
    if (boundary > 0 && j === boundary && boundaryObserved === null) {
      boundaryObserved = i
    }
  }
  return { jEnd, score: bestScore, states, boundaryObserved, startObs: i }
}

function countMatches(states, start, end) {
  let matched = 0
  for (let c = start; c < end; c++) {
    if (states[c] === 0) matched++
  }
  const total = Math.max(0, end - start)
  return { matched, total, ratio: total ? matched / total : 0 }
}

/**
 * Decide whether the observed stream has started the given page.
 *
 * With `previousRef`, the current page reference, the next page's optional
 * basmalah, and the next page's opening `probeChars` consonants are aligned
 * together against the observed stream. The alignment must reach the end of
 * the probe with high match coverage; `nextStart` is the observed index where
 * the next page's own words begin (after a recited basmalah if present). This
 * is the normal live-session path and is immune to repeated phrases inside
 * the current page because the current page reference must be crossed first.
 *
 * Without `previousRef`, only the probe is aligned against the tail of the
 * observed stream, which is useful for isolated experiments/tests.
 *
 * @param {ReturnType<typeof buildPageReference>} ref next page reference
 * @param {string} observed observed consonant stream
 * @param {{
 *   windowChars?: number,
 *   probeChars?: number,
 *   minRatio?: number,
 *   minMatch?: number,
 *   maxRefGap?: number,
 *   previousRef?: ReturnType<typeof buildPageReference>|null,
 * }} [options]
 * @returns {{
 *   detected: boolean,
 *   score: number,
 *   matched: number,
 *   total: number,
 *   ratio: number,
 *   probeChars: number,
 *   usedBasmalah: boolean,
 *   basmalahMatched: number,
 *   basmalahRatio: number,
 *   frontier: number,
 *   windowStart: number,
 *   nextStart: number|null,
 * }}
 */
export function detectNextPage(ref, observed, options = {}) {
  const previousRef = options.previousRef || null
  const windowChars = Math.max(
    1,
    Math.floor(options.windowChars ?? (previousRef ? 1200 : 800)),
  )
  const minRatio = options.minRatio ?? 0.72
  const maxRefGap = Math.max(0, Math.floor(options.maxRefGap ?? 6))
  const windowStart = Math.max(0, observed.length - windowChars)
  const window = observed.slice(windowStart)

  const empty = {
    detected: false,
    score: 0,
    matched: 0,
    total: 0,
    ratio: 0,
    probeChars: 0,
    usedBasmalah: false,
    basmalahMatched: 0,
    basmalahRatio: 0,
    frontier: 0,
    windowStart,
    nextStart: null,
  }
  if (!ref || !ref.refCodes || !ref.refCodes.length || !observed.length) return empty

  // The page turn should happen as soon as the opening word is recognizable,
  // not after the whole first ayah. Very short opening words are padded to at
  // least six consonants because a one/two-consonant probe is too ambiguous
  // against the tail of the current page. If recognition noise makes that
  // early probe fail, progressively longer probes give it another chance.
  const firstWordChars =
    ref.wordCharEnd && ref.wordCharEnd.length && ref.wordCharStart
      ? ref.wordCharEnd[0] - ref.wordCharStart[0]
      : 0
  const requestedProbe =
    options.probeChars !== undefined && options.probeChars !== null
      ? Math.max(1, Math.floor(options.probeChars))
      : null
  let probes
  if (requestedProbe) {
    probes = [Math.min(ref.refCodes.length, requestedProbe)]
  } else {
    const early = Math.max(6, firstWordChars)
    const lengths = [early, Math.max(16, early), Math.max(64, early)]
      .map((n) => Math.min(ref.refCodes.length, n))
      .filter((n) => n > 0)
    probes = [...new Set(lengths)].sort((a, b) => a - b)
  }

  let last = null
  for (const probeChars of probes) {
    const result = detectWithProbe(
      ref,
      window,
      windowStart,
      probeChars,
      previousRef,
      { minRatio, maxRefGap, minMatch: options.minMatch },
    )
    if (result.detected) return result
    last = result
  }
  return last || empty
}

/**
 * One probe attempt with a fixed number of next-page consonants.
 * Kept separate so the public detector can retry with a longer opening
 * prefix when the first attempt is too short or too noisy.
 */
function detectWithProbe(ref, window, windowStart, probeChars, previousRef, options) {
  const minRatio = options.minRatio
  const maxRefGap = options.maxRefGap
  const pageLen = Math.min(probeChars, ref.refCodes.length)
  const minMatch =
    options.minMatch !== undefined && options.minMatch !== null
      ? Math.max(1, Math.floor(options.minMatch))
      : Math.max(1, Math.ceil(pageLen * minRatio))
  let pageText = ''
  for (let i = 0; i < pageLen; i++) pageText += String.fromCharCode(ref.refCodes[i])
  const basmText = ref.hasBasmalah ? BASMALAH_SKELETON : ''
  const maxGap = Math.min(maxRefGap, Math.floor(pageLen * 0.1))
  const refTol = maxGap

  if (previousRef && previousRef.refCodes && previousRef.refCodes.length) {
    const previousLen = previousRef.refCodes.length
    let previousText = ''
    for (let i = 0; i < previousLen; i++) {
      previousText += String.fromCharCode(previousRef.refCodes[i])
    }
    // The displayed basmalah before the next page is optional. Leaving it out
    // of the combined reference lets the aligner treat a recited basmalah as
    // leading observed insertions, which still places `nextStart` after it.
    const combinedText = previousText + pageText
    const boundary = previousLen
    const totalLen = combinedText.length
    const result = alignAnchored(combinedText, window, boundary, Math.max(1, totalLen - refTol))
    const frontierOk = result.jEnd > 0 && result.jEnd >= totalLen - refTol
    const consumedEnd = Math.min(totalLen, result.jEnd)
    const stats =
      frontierOk && consumedEnd > boundary
        ? countMatches(result.states, boundary, consumedEnd)
        : { matched: 0, total: pageLen, ratio: 0 }
    let detected =
      frontierOk &&
      stats.matched >= minMatch &&
      stats.ratio >= minRatio &&
      result.boundaryObserved !== null
    let nextStart = null
    if (detected) {
      if (result.boundaryObserved >= 0 && result.boundaryObserved <= window.length) {
        nextStart = windowStart + result.boundaryObserved
      } else {
        detected = false
      }
    }
    return {
      detected,
      score: result.score,
      matched: stats.matched,
      total: stats.total,
      ratio: stats.ratio,
      probeChars: pageLen,
      usedBasmalah: false,
      basmalahMatched: 0,
      basmalahRatio: 0,
      frontier: result.jEnd,
      windowStart,
      nextStart,
    }
  }

  // Probe-only fallback (no previous-page context), useful for isolated
  // experiments/tests. Accept an optional recited basmalah.
  let usedBasmalah = false
  let result
  let basmalahMatched = 0
  let basmalahRatio = 0
  if (basmText) {
    const probeText = basmText + pageText
    const withBasm = alignAnchored(probeText, window, basmText.length, probeText.length - refTol)
    const basmEnd = Math.min(basmText.length, withBasm.jEnd)
    const bm = countMatches(withBasm.states, 0, basmEnd)
    basmalahMatched = bm.matched
    basmalahRatio = bm.ratio
    if (withBasm.jEnd > 0 && bm.matched >= 4 && bm.ratio >= 0.4) {
      usedBasmalah = true
      result = withBasm
    } else {
      result = alignAnchored(pageText, window, 0, pageLen - refTol)
    }
  } else {
    result = alignAnchored(pageText, window, 0, pageLen - refTol)
  }
  const offset = usedBasmalah ? basmText.length : 0
  const end = offset + pageLen
  const frontierOk = result.jEnd > 0 && result.jEnd >= end - refTol
  const consumedEnd = Math.min(end, result.jEnd)
  const stats =
    frontierOk && consumedEnd > offset
      ? countMatches(result.states, offset, consumedEnd)
      : { matched: 0, total: end - offset, ratio: 0 }
  let detected = frontierOk && stats.matched >= minMatch && stats.ratio >= minRatio
  let nextStart = null
  if (detected) {
    const localStart = usedBasmalah ? result.boundaryObserved : result.startObs
    if (Number.isInteger(localStart) && localStart >= 0 && localStart <= window.length) {
      nextStart = windowStart + localStart
    } else {
      detected = false
    }
  }
  return {
    detected: detected && nextStart !== null,
    score: result.score,
    matched: stats.matched,
    total: stats.total,
    ratio: stats.ratio,
    probeChars: pageLen,
    usedBasmalah,
    basmalahMatched,
    basmalahRatio,
    frontier: result.jEnd,
    windowStart,
    nextStart,
  }
}

export { TOKENS }
