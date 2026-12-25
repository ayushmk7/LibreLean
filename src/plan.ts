import { isDeepStrictEqual } from 'node:util'
import type { Step } from './schema.ts'

export type PlanStep = Step & { rawIndex: number }
export type Plan = { schemaVersion: 1; decl: string; steps: PlanStep[] }

const wrappers = new Set([
  'Lean.Parser.Term.byTactic',
  'by',
  'Lean.Parser.Tactic.tacticSeq',
  'Lean.Parser.Tactic.tacticSeq1Indented',
])

// shortcut: only linear traces, use tree links when supporting branches and nested proofs.
export function plan(records: Step[], decl: string): Plan {
  const steps: PlanStep[] = []
  let expected: Step['before'] | undefined
  for (const [rawIndex, record] of records.entries()) {
    if (record.decl !== decl) continue
    expected ??= record.before
    if (wrappers.has(record.kind)) continue

    const previous = steps.at(-1)
    if (previous?.kind === 'Lean.Parser.Tactic.intro' &&
        (record.kind === 'null' || record.kind === 'ident') &&
        record.startPos >= previous.startPos && record.endPos <= previous.endPos) continue

    if (record.before.length !== 1 || record.after.length > 1 ||
        !isDeepStrictEqual(record.before, expected) || record.startPos < (previous?.endPos ?? 0)) {
      throw new Error(`Unsupported or discontinuous proof "${decl}" at record ${rawIndex} (${record.kind})`)
    }
    steps.push({ ...record, rawIndex })
    expected = record.after
  }
  if (!steps.length) throw new Error(`No tactic steps for "${decl}"`)
  if (expected?.length) throw new Error(`Open goals at the end of "${decl}"`)
  return { schemaVersion: 1, decl, steps }
}
