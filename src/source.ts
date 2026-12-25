import type { PlanStep } from './plan.ts'

export type SourceLine = { number: number; text: string; stepIndex: number | null }

/**
 * Source lines from the top of the file to the last step, each linked to the step whose
 * UTF-8 byte range overlaps it.
 */
// shortcut: only the file's first declaration, needs a declaration start offset to support others.
// If steps share a line, the first one gets it.
export function sourceLines(source: string, steps: PlanStep[]): SourceLine[] {
  const proofEnd = Math.max(0, ...steps.map(s => s.endPos))
  const encoder = new TextEncoder()
  const lines: SourceLine[] = []
  let start = 0
  for (const [i, text] of source.split('\n').entries()) {
    if (start >= proofEnd) break
    const end = start + encoder.encode(text).length
    const index = steps.findIndex(s => s.startPos < end && s.endPos > start)
    lines.push({ number: i + 1, text, stepIndex: index < 0 ? null : index })
    start = end + 1 // newline byte
  }
  return lines
}
