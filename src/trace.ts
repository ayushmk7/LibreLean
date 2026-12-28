import { isDeepStrictEqual } from 'node:util'
import type { RichGoal, RichHyp, RichStep, TraceStep } from './rich.ts'

const tactic = (...names: string[]) => names.map(n => `Lean.Parser.Tactic.${n}`)

// Syntax around tactics, never a step. `null` and `ident` cover the pieces of `intro x y` and `rw [a, b]`.
const wrappers = new Set([
  'null', 'ident', 'Lean.cdotTk', 'Lean.calcSteps', 'Lean.Parser.Term.byTactic',
  ...tactic('tacticSeq', 'tacticSeq1Indented', 'tacticSeqBracketed', 'Conv.convSeq', 'Conv.convSeq1Indented'),
])
// These try a tactic and undo it if it fails.
const speculative = new Set(tactic('tacticTry_', 'tacticRepeat_', "repeat'", "repeat1'", 'anyGoals', 'tacticIterate____'))
// These run alternatives in order and stop at the first that works.
const alternatives = new Set(['Lean.solveTactic', ...tactic('first')])
// Combinators only direct other tactics, so they are dropped when those tactics are kept.
const combinators = new Set([
  ...speculative, ...alternatives, 'Lean.cdot',
  ...tactic('paren', 'focus', 'case', "case'", '«tacticNext_=>_»', '«tactic_<;>_»', 'allGoals'),
])

// A token's kind is its own text, e.g. `by` or `«]»`.
const isWrapper = (s: RichStep) => wrappers.has(s.kind) || s.kind.replace(/^«(.*)»$/, '$1') === s.src
const has = (goals: RichGoal[], id: string) => goals.some(g => g.id === id)
const minus = (a: RichGoal[], b: RichGoal[]) => a.filter(g => !has(b, g.id))
const cleanTag = (tag: string) => tag === '[anonymous]' ? '' : tag.replace(/\._@.*$/, '')
const undagger = (type: string) => type.replace(/✝[¹²³⁰⁴-⁹]*/g, '')
const join = (outer: string, label: string) => outer && label ? `${outer}.${label}` : outer || label

/** Lean may prefix a case tag with the tag of the goal it came from; `join` adds that part. */
function caseLabel(tag: string, sourceTag: string): string {
  const [label, source] = [cleanTag(tag), cleanTag(sourceTag)]
  return source && label.startsWith(`${source}.`) ? label.slice(source.length + 1) : label
}

/**
 * Facts and objects gained in every new goal, compared by local id so shadowed names stay distinct.
 * Facts that hold in only one of several new goals are left out; read them from `after`.
 */
function gained(acted: RichGoal[], created: RichGoal[]): RichHyp[] {
  const old = acted.flatMap(g => g.hyps)
  const perGoal = created.map(goal => goal.hyps.filter(h => {
    // `simp at h` can change a fact and keep its id. Shadowing only adds a dagger to the printed names.
    if (old.some(o => o.id === h.id)) return !old.some(o => o.id === h.id && undagger(o.type) === undagger(h.type))
    // `subst` and similar re-introduce unchanged facts under a new id; the old id is then gone.
    return !old.some(o => o.name === h.name && o.type === h.type && o.isProp === h.isProp &&
      isDeepStrictEqual(o.typeExpr, h.typeExpr) && !goal.hyps.some(k => k.id === o.id))
  }))
  return (perGoal[0] ?? []).filter(h => perGoal.every(hyps => hyps.some(k => k.id === h.id)))
}

/**
 * The tactics that ran in `decl`, in execution order, linked by Lean's own tree.
 * `parentIndex` must index `steps`. Evidence is copied as reported: a parent's uses include its children's.
 * Unrecognised tactics are kept. This says nothing about whether Lean accepted the proof.
 */
export function trace(steps: RichStep[], decl: string): TraceStep[] {
  const own: number[] = []
  const children = new Map<number, number[]>()
  const parentOf = (i: number) => {
    const p = steps[i].parentIndex
    return p !== null && steps[p].decl === decl ? p : null
  }
  steps.forEach((s, i) => {
    if (s.decl !== decl) return
    const p = s.parentIndex
    if (p !== null && !(Number.isInteger(p) && p >= 0 && p < i)) {
      throw new Error(`Record ${i} in "${decl}" has invalid parentIndex ${p}`)
    }
    own.push(i)
    const parent = parentOf(i)
    if (parent !== null) children.set(parent, [...children.get(parent) ?? [], i])
  })
  if (!own.length) throw new Error(`No tactic records for "${decl}"`)

  const undone = new Set<number>()
  const kept = new Set<number>()
  const nearest = (i: number, test: (p: number) => boolean) => {
    let p = parentOf(i)
    while (p !== null && !test(p)) p = parentOf(p)
    return p
  }
  for (const i of own) {
    const s = steps[i]
    const p = parentOf(i)
    if (p !== null) {
      const parent = steps[p]
      const failed = speculative.has(parent.kind) && (isDeepStrictEqual(s.before, s.after) ||
        minus(s.before, s.after).some(g => has(parent.after, g.id))) // "solved" goal is still open
      const superseded = alternatives.has(parent.kind) && children.get(p)!.at(-1) !== i
      if (undone.has(p) || failed || superseded) {
        undone.add(i)
        continue
      }
    }
    if (isWrapper(s)) continue
    // A macro's expansion can repeat its own text and goals one level down.
    const outer = nearest(i, q => kept.has(q))
    if (outer !== null && !combinators.has(steps[outer].kind) && steps[outer].startPos === s.startPos &&
        steps[outer].endPos === s.endPos && isDeepStrictEqual(steps[outer].before, s.before)) continue
    kept.add(i)
  }
  // Innermost first, so a combinator survives only if nothing inside it did.
  const hasKeptChild = new Set<number>()
  for (const i of own.toReversed()) {
    if (kept.has(i) && combinators.has(steps[i].kind) && hasKeptChild.has(i)) kept.delete(i)
    const p = parentOf(i)
    if (p !== null && (kept.has(i) || hasKeptChild.has(i))) hasKeptChild.add(p)
  }

  const goalBranch = new Map<string, string>()
  const recordBranch = new Map<number, string>()
  const depth = new Map<number, number>()
  const result: TraceStep[] = []
  for (const i of own) {
    if (undone.has(i)) continue
    const s = steps[i]
    const p = parentOf(i)
    const outer = nearest(i, q => kept.has(q))
    const context = p === null ? '' : recordBranch.get(p)!

    // Goals no earlier step produced: an induction, cases or match arm, or a nested proof.
    const isArm = s.kind === 'null' && s.src.startsWith('|')
    for (const g of s.before) {
      if (goalBranch.has(g.id)) continue
      const label = !isArm ? '' : caseLabel(g.tag, outer === null ? '' : steps[outer].before[0]?.tag ?? '') ||
        s.src.replace(/^\|\s*|\s*=>$/g, '')
      goalBranch.set(g.id, join(context, label))
    }

    const changed = minus(s.before, s.after)
    const acted = changed.length ? changed : s.before.slice(0, 1)
    const branches = new Set(acted.map(g => goalBranch.get(g.id)!))
    const branch = branches.size === 1 ? [...branches][0] : context
    recordBranch.set(i, branch)
    if (!kept.has(i)) continue

    const created = minus(s.after, s.before)
    const labels = created.map(g => caseLabel(g.tag, acted[0]?.tag ?? ''))
    created.forEach((g, n) => {
      if (goalBranch.has(g.id)) return
      const unique = labels[n] && labels.indexOf(labels[n]) === labels.lastIndexOf(labels[n])
      goalBranch.set(g.id, created.length === 1 ? branch : join(branch, unique ? labels[n] : `${labels[n] || 'goal'}_${n + 1}`))
    })

    depth.set(i, outer === null ? 0 : depth.get(outer)! + 1)
    result.push({ ...s, rawIndex: i, parent: outer, depth: depth.get(i)!, branch, newFacts: gained(acted, created) })
  }
  if (!result.length) throw new Error(`No tactic steps for "${decl}"`)
  return result
}
