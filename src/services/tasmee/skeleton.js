/**
 * Consonant-skeleton normalization for the Quran phoneme token vocabulary.
 *
 * The acoustic model may emit a different elongation token (e.g. `اا` vs
 * `اااا`) or vowel-only token than the reference stream; stripping diacritics,
 * weak letters and repeated letters collapses both streams to the same
 * consonant sequence. This is the exact JS port of the offline alignment
 * prototype (`strip_marks` + consonant skeleton) used to build the reference.
 */
import { TOKENS } from './tokenTable.js'

const WEAK = new Set(['ا', 'و', 'ي', 'ى'])

function isArabicLetterCode(o) {
  return (o >= 0x0621 && o <= 0x064a) || o === 0x0671
}

function isMarkCode(o) {
  return (
    (o >= 0x0610 && o <= 0x061a) ||
    (o >= 0x064b && o <= 0x065f) ||
    o === 0x0670 ||
    (o >= 0x06d6 && o <= 0x06ed) ||
    (o >= 0x08d3 && o <= 0x08ff)
  )
}

export function stripMarks(input) {
  let out = ''
  for (const c of String(input || '')) {
    const o = c.codePointAt(0)
    if (c === 'ٔ' || c === 'ٕ' || o === 0x0654 || o === 0x0655) {
      out += 'ء'
      continue
    }
    if (c === 'ۦ') {
      out += 'ي'
      continue
    }
    if (c === 'ۥ') {
      out += 'و'
      continue
    }
    if (c === 'ں' || c === '۾') {
      out += 'ن'
      continue
    }
    if (c === 'ڇ') continue
    if (c === 'ٱ') {
      out += 'ٱ'
      continue
    }
    if (c === 'آ') {
      out += 'ءا'
      continue
    }
    if (c === 'أ' || c === 'إ') {
      out += 'ء'
      continue
    }
    if (c === 'ؤ' || c === 'ئ') {
      out += 'ء'
      continue
    }
    if (c === 'ى') {
      out += 'ا'
      continue
    }
    if (c === 'ة') {
      out += 'ت'
      continue
    }
    if (c === 'ـ') continue
    if (isMarkCode(o)) continue
    if (isArabicLetterCode(o)) out += c
  }
  return out
}

/** Collapse diacritics/weak letters/repeats to a consonant skeleton. */
export function consonantSkeleton(input) {
  const stripped = stripMarks(input)
  let out = ''
  for (const c of stripped) {
    if (WEAK.has(c)) continue
    if (!out || out[out.length - 1] !== c) out += c
  }
  return out
}

/** Per-token skeleton (each non-empty skeleton is one consonant letter). */
export const TOKEN_SKELETONS = TOKENS.map((t) => consonantSkeleton(t))

export function tokenSkeleton(id) {
  return TOKEN_SKELETONS[id] || ''
}
