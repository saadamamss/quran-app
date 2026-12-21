/**
 * Reference builder + streaming alignment for tasmee (recitation verification).
 *
 * The acoustic model produces a stream of phoneme tokens. We compare the
 * consonant skeleton of the emitted tokens with the consonant skeleton of the
 * page's reference tokens using a semi-global alignment (reference suffix may
 * remain unattempted, observed tokens must be explained). Each reference
 * consonant is mapped to its word, giving progressive word verdicts:
 *   ok / err / mutashabih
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

  for (const key of order) {
    const entry = page.tasmee?.[key]
    if (!entry) continue
    const tokenBytes = decodeBase64Bytes(entry.tokens)
    const bounds = entry.bounds
    const mutSet = new Set(entry.mut || [])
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
        mut: mutSet.has(wi),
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
 *   words: { state: 'pending'|'ok'|'err'|'mutashabih', matched: boolean,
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
    const prevBase = (i - 1) * W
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
    const isMut = ref.words[wi].mut
    let state
    let matched = false
    let partial = false
    if (total === 0) {
      state = 'pending'
    } else if (consumed === 0) {
      state = 'pending'
    } else if (consumed < total) {
      partial = true
      if (final) {
        state = isMut ? 'mutashabih' : 'err'
        matched = false
      } else {
        state = 'pending'
      }
    } else {
      matched = sub === 0 && del === 0
      state = isMut ? 'mutashabih' : matched ? 'ok' : 'err'
    }
    wordResults[wi] = {
      state,
      matched,
      partial,
      consumed: consumed === total && total > 0,
      mut: isMut,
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

export { TOKENS }
