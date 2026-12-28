// Checks 5-7 and the outline rule (docs/lean-proof-reader.md, sections 5 and 6).
import type { Expr, RichGoal, RichHyp, TraceStep } from './rich.ts'

export type OutlineStep = TraceStep & { covered: boolean }
export type Dependency = { id: string; name: string; type: string; from: number; folded: boolean }
export type Decision = { folded: boolean; dependencies: Dependency[] }

// Read from the source, because Lean's internal tactic names change between versions.
const protectedStart = new RegExp('^(?:[·.]|(?:' + [
  'have', 'haveI', 'suffices', 'replace', 'obtain', 'rcases', // facts
  'induction', 'cases', 'by_cases', 'case', 'next', 'match', 'split', 'split_ifs', 'fin_cases', 'interval_cases',
  'by_contra', 'by_contradiction', 'exfalso',
  'use', 'exists', 'existsi',
].join('|') + ')(?![\\p{L}\\p{N}_]))', 'u')
// Matches comments too, which only keeps a step visible.
const admission = /(?<![\p{L}\p{N}_.])(?:sorry|admit)(?![\p{L}\p{N}_])/u

const findFact = (goals: RichGoal[], id: string): RichHyp | undefined =>
  goals.flatMap(g => g.hyps).find(h => h.id === id)
const isFalse = (g: RichGoal) => g.targetExpr.head === 'False' || g.target === 'False'
const needsWitness = (e: Expr): boolean =>
  e.head === 'Exists' || e.text.startsWith('∃') ||
  ((e.head === 'And' || e.head === 'Or') && (e.args ?? []).some(needsWitness))

function isProtected(s: OutlineStep, previous?: OutlineStep, parent?: OutlineStep): boolean {
  if (!s.covered || protectedStart.test(s.src) || admission.test(s.src)) return true

  const opened = s.after.filter(g => !s.before.some(b => b.id === g.id))
  const finished = s.before.filter(g => !s.after.some(a => a.id === g.id))
  if (opened.length > 1) return true
  if (opened.some(isFalse) && !finished.some(isFalse)) return true
  if (s.usesLemmas.some(l => /(?:^|\.)(?:byContradiction|by_contradiction)$/.test(l))) return true
  if (finished.some(g => needsWitness(g.targetExpr) && !opened.some(o => o.target === g.target))) return true

  // The first step of a case, so no case disappears from the outline.
  return s.branch !== '' && (previous
    ? previous.branch !== s.branch || previous.after.length > 1
    : parent?.branch !== s.branch)
}

/**
 * Decides what the outline folds, one entry per input step in the same order.
 * `from` is an index into `steps`. Facts from the theorem statement have no
 * producing step, so they are not listed.
 */
export function outline(steps: OutlineStep[]): Decision[] {
  const position = new Map(steps.map((s, i) => [s.rawIndex, i]))
  if (position.size !== steps.length) throw new Error('Duplicate rawIndex in trace')
  const parents = steps.map((s, i) => {
    if (s.parent === null) return -1
    const p = position.get(s.parent)
    if (p === undefined || p >= i) throw new Error(`Record ${s.rawIndex}: parent ${s.parent} is not an earlier step`)
    return p
  })

  const latest = new Map<string, number>() // fact ID -> latest step that introduced it
  const uses = steps.map((s, i) => {
    const found = [...new Set(s.usesFactIds)].map(id => {
      const fact = findFact(s.before, id)
      if (!fact) throw new Error(`Record ${s.rawIndex}: used fact ${id} is not in its goals`)
      let from = latest.get(id)
      if (from === undefined) {
        // Induction hypotheses and similar facts appear only inside the step that opened the case.
        let p = parents[i]
        while (p >= 0 && findFact(steps[p].before, id)) p = parents[p]
        if (p >= 0) from = p
      }
      return { id, fact, from }
    })
    const missing = s.usesFacts.find(name => !found.some(f => f.fact.name === name))
    if (missing !== undefined) throw new Error(`Record ${s.rawIndex}: no ID for used fact ${missing}`)
    for (const h of s.newFacts) {
      // Simplifying a hypothesis can keep its local ID while changing its type.
      if (findFact(s.before, h.id)?.type !== h.type) latest.set(h.id, i)
    }
    return found
  })

  // Lean reports a nested step's facts on its ancestors as well: count those once, at the nested step.
  const usedBelow = steps.map(() => new Set<string>())
  const useCount = new Map<string, number>()
  for (let i = steps.length - 1; i >= 0; i--) {
    for (const { id } of uses[i]) {
      if (!usedBelow[i].has(id)) useCount.set(id, (useCount.get(id) ?? 0) + 1)
      usedBelow[i].add(id)
    }
    if (parents[i] >= 0) for (const id of usedBelow[i]) usedBelow[parents[i]].add(id)
  }

  const previousIn = new Map<number, OutlineStep>()
  const keep = steps.map((s, i) => {
    const result = isProtected(s, previousIn.get(parents[i]), steps[parents[i]])
    previousIn.set(parents[i], s)
    return result
  })
  for (const { id, from } of uses.flat()) {
    if (from !== undefined && useCount.get(id)! > 1) keep[from] = true
  }
  // A visible step can't sit inside a folded one.
  for (let i = steps.length - 1; i >= 0; i--) if (keep[i] && parents[i] >= 0) keep[parents[i]] = true

  return steps.map((_, i) => ({
    folded: !keep[i],
    dependencies: uses[i].flatMap(({ fact, from }) =>
      from === undefined ? [] : [{ id: fact.id, name: fact.name, type: fact.type, from, folded: !keep[from] }]),
  }))
}
