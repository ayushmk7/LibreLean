import type { Audit, Expr, RichHyp, Theorem, TraceStep } from './rich.ts'
import { describe } from './templates.ts'
import { formula } from './symbols.ts'
import { outline } from './folds.ts'
import { trace } from './trace.ts'
import { sourceLines } from './source.ts'

const ordinaryAxioms = new Set(['propext', 'Classical.choice', 'Quot.sound'])

export function statementWarnings(t: Theorem) {
  const warnings = t.unused.map(name => 'Unused hypothesis: ' + name)
  if (t.contradiction === 'found') warnings.push('Lean derived False from the hypotheses.')
  warnings.push(...t.numberTraps)
  if (t.directSorry) warnings.push('Gap: this proof contains sorry.')
  else if (t.axioms.includes('sorryAx')) warnings.push('Gap: this theorem depends on an admitted proof.')
  for (const name of t.axioms) {
    if (!ordinaryAxioms.has(name) && name !== 'sorryAx') warnings.push('Additional axiom: ' + name)
  }
  return warnings
}

// Only expressions belonging to this precise transition may reach a template.
export function tracedFormula(step: TraceStep, expr: Expr): string {
  const found = [...step.before, ...step.after].some(goal =>
    goal.targetExpr === expr || goal.hyps.some(h => h.typeExpr === expr))
  if (!found) throw new Error('Untraceable formula at record ' + step.rawIndex)
  return formula(expr)
}

type Candidate = ReturnType<typeof describe>
function fallback() {
  return { title: 'Unexplained step', sentence: 'Reason unavailable. Inspect the Lean proof state.',
    evidence: [] as RichHyp[], reasons: [] as string[], covered: false }
}

export function checkEvidence(step: TraceStep, claim: Candidate) {
  const available = step.before.flatMap(g => g.hyps)
  const uses = step.usesFactIds.map((id, i) => available.find(h =>
    h.id === id && h.isProp && h.name === step.usesFacts[i]))
  if (uses.some(h => !h)) return fallback()
  for (const reason of claim.reasons) {
    if (!step.usesLemmas.includes(reason) && !uses.some(h => h?.name === reason)) return fallback()
  }
  const context = [...available, ...step.after.flatMap(g => g.hyps)]
  for (const fact of claim.evidence) {
    if (!context.includes(fact)) return fallback()
    if (available.includes(fact) && fact.isProp && !uses.includes(fact)) return fallback()
  }
  return claim
}

function checkedStep(step: TraceStep) {
  const claim = describe(step, expr => tracedFormula(step, expr))
  return { ...step, ...checkEvidence(step, claim) }
}

export function checkDocument(data: Audit, source: string, t: Theorem) {
  if (data.diagnostics.some(d => d.severity === 'error')) throw new Error('Lean rejected this file')
  const records = data.steps.filter(s => s.decl === t.decl)
  const checked = records.length ? trace(data.steps, t.decl).map(checkedStep) : []
  const visibility = outline(checked)
  const steps = checked.map((step, index) => {
    const links = visibility[index]
    const hidden = links.dependencies.filter(d => d.folded).map(d => d.name + ' : ' + d.type)
    const note = !links.folded && hidden.length ? ' Using ' + hidden.join(', ') + ' (folded).' : ''
    return { ...step, ...links, sentence: step.sentence + note }
  })
  const admitted = t.directSorry || t.axioms.includes('sorryAx')
  const roots = records.filter(s => s.parentIndex === null)
  const incomplete = roots.length !== 1 || roots[0].kind !== 'Lean.Parser.Term.byTactic' ||
    roots[0].after.length > 0 || roots[0].endPos !== t.range[1] || !steps.length
  const status = admitted ? 'admitted' : !records.length ? 'untraced' : incomplete ? 'partial' : 'checked'
  return { ...t, status, warnings: statementWarnings(t), steps, lines: sourceLines(source, steps, t.range) }
}

export function checkFile(data: Audit, source: string, fileName: string) {
  const hasErrors = data.diagnostics.some(d => d.severity === 'error')
  const documents = hasErrors ? [] : data.theorems.map(t => checkDocument(data, source, t))
  return { fileName, hasErrors, documents, diagnostics: data.diagnostics }
}
