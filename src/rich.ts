import { createHash } from 'node:crypto'
import { type Check, type Goal, type Hyp, type Step, arrayOf, boolean, checkSpans,
  goalFields, object, offset, stepFields, string } from './schema.ts'

export type Expr = { text: string; head?: string; args?: Expr[] }
export type RichHyp = Hyp & { id: string; typeExpr: Expr }
export type RichGoal = Omit<Goal, 'hyps'> & { targetExpr: Expr; hyps: RichHyp[] }
export type RichStep = Omit<Step, 'before' | 'after'> & {
  before: RichGoal[]; after: RichGoal[]; parentIndex: number | null; usesFactIds: string[]
}
export type TraceStep = RichStep & {
  rawIndex: number; parent: number | null; depth: number; branch: string; newFacts: RichHyp[]
}

export type Theorem = {
  decl: string; statement: string; range: number[]; axioms: string[]; directSorry: boolean
  unused: string[]; contradiction: 'found' | 'inconclusive'; numberTraps: string[]
  definitions: { name: string; body: string; description: string }[]
}
export type Audit = {
  schemaVersion: 2; sourceHash: string; steps: RichStep[]; theorems: Theorem[]
  diagnostics: {severity: string; message: string; line: number; column: number}[]
}

export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const expr: Check = (v, path) => {
  if (v && typeof v === 'object' && 'head' in v) {
    object({text: string, head: string, args: arrayOf(expr)})(v, path)
  } else object({text: string})(v, path)
}
const goals = arrayOf(object({
  ...goalFields, targetExpr: expr,
  hyps: arrayOf(object({ id: string, name: string, type: string, isProp: boolean, typeExpr: expr })),
}))
const steps = arrayOf(object({
  ...stepFields, before: goals, after: goals, usesFactIds: arrayOf(string),
  parentIndex: (v, path) => { if (v !== null) offset(v, path) },
}))
const theorem = object({
  decl: string, statement: string, range: arrayOf(offset), axioms: arrayOf(string), directSorry: boolean,
  unused: arrayOf(string), contradiction: string, numberTraps: arrayOf(string),
  definitions: arrayOf(object({name: string, body: string, description: string})),
})
const audit = object({
  schemaVersion: offset, sourceHash: string, steps, theorems: arrayOf(theorem),
  diagnostics: arrayOf(object({severity: string, message: string, line: offset, column: offset})),
})

export function parseAudit(value: unknown, source: string): Audit {
  audit(value, 'audit')
  const data = value as Audit
  if (data.schemaVersion !== 2 || data.sourceHash !== digest(source)) {
    throw new Error('Wrong audit version or source fingerprint')
  }
  if (data.diagnostics.some(d => !['information', 'warning', 'error'].includes(d.severity)) ||
      data.theorems.some(t => !['found', 'inconclusive'].includes(t.contradiction))) {
    throw new Error('Unknown Lean diagnostic or probe outcome')
  }
  const bytes = Buffer.from(source)
  const boundary = (n: number) => n <= bytes.length && (bytes[n] & 0xc0) !== 0x80
  for (const { decl, range } of data.theorems) {
    if (range.length !== 2 || range[0] >= range[1] || !boundary(range[0]) || !boundary(range[1])) {
      throw new Error('Invalid declaration span for ' + decl)
    }
  }
  checkSpans(data.steps, source)
  for (const [i, step] of data.steps.entries()) {
    if (step.parentIndex !== null && step.parentIndex >= i) throw new Error('Invalid parent at step ' + i)
    if (step.usesFacts.length !== step.usesFactIds.length) throw new Error('Missing fact identity at step ' + i)
    for (const [j, id] of step.usesFactIds.entries()) {
      if (!step.before.some(g => g.hyps.some(h => h.id === id && h.isProp && h.name === step.usesFacts[j]))) {
        throw new Error('Unresolved fact identity at step ' + i)
      }
    }
    for (const goal of [...step.before, ...step.after]) {
      if (goal.target !== goal.targetExpr.text || goal.hyps.some(h => h.type !== h.typeExpr.text)) {
        throw new Error('Inconsistent expression at step ' + i)
      }
    }
  }
  return data
}
