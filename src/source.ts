import type { PlanStep } from './plan.ts'

export type SourceLine = { number: number; start: number; text: string; stepIndex: number | null }

/** Select whole source lines using Lean's UTF-8 byte offsets, keeping original line numbers. */
export function sourceLines(source: string, steps: PlanStep[], range?: number[] | null): SourceLine[] {
  const proofEnd = Math.max(range?.[1] ?? 0, ...steps.map(s => s.endPos))
  const lines: SourceLine[] = []
  let start = 0
  for (const [i, text] of source.split('\n').entries()) {
    if (start >= proofEnd) break
    const end = start + Buffer.byteLength(text)
    if (end >= (range?.[0] ?? 0)) {
      // A tactic starting here wins over an enclosing induction or have.
      const begins = steps.findIndex(s => s.startPos >= start && s.startPos < end)
      const index = begins >= 0 ? begins : steps.findLastIndex(s => s.startPos < end && s.endPos > start)
      lines.push({ number: i + 1, start, text, stepIndex: index < 0 ? null : index })
    }
    start = end + 1
  }
  return lines
}
