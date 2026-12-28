import { explain } from './explain.ts'
import type { Expr, RichGoal, RichHyp, TraceStep } from './rich.ts'

export type Description = {
  title: string
  sentence: string
  covered: boolean
  evidence: RichHyp[] // facts used, then facts introduced
  reasons: string[] // names from usesFacts and usesLemmas, plumbing removed
}
export type Review = { by: string | null; at: string | null }

// state: the lead plus whatever changed. suffices: backward steps. The rest have their own wording.
type Mode = 'state' | 'suffices' | 'intro' | 'witness' | 'split' | 'cases' | 'induction' | 'subst' | 'gap'
type Template = { title: string; mode: Mode; lead: string; join: string; review: Review }

const row = (title: string, mode: Mode, lead = 'By', join = ' '): Template =>
  ({ title, mode, lead, join, review: { by: null, at: null } })

// Keyed by the tactic's own keyword. `join` links the lead to its reasons.
export const templates: Record<string, Template> = {
  intro: row('Introduce assumptions', 'intro'),
  intros: row('Introduce assumptions', 'intro'),
  rintro: row('Introduce assumptions', 'intro'),
  by_contra: row('Argue by contradiction', 'intro'),
  have: row('Establish a fact', 'state'),
  obtain: row('Unpack a fact', 'state'),
  rcases: row('Unpack a fact', 'state'),
  exact: row('Close the goal', 'state'),
  assumption: row('Close the goal by assumption', 'state'),
  contradiction: row('Find a contradiction', 'state'),
  trivial: row('Close the goal', 'state'),
  apply: row('Reduce the goal', 'suffices'),
  refine: row('Reduce the goal', 'suffices'),
  "refine'": row('Reduce the goal', 'suffices'),
  suffices: row('Reduce the goal', 'suffices'),
  exfalso: row('Aim for a contradiction', 'suffices'),
  left: row('Prove the left alternative', 'suffices'),
  right: row('Prove the right alternative', 'suffices'),
  use: row('Give a witness', 'witness'),
  exists: row('Give a witness', 'witness'),
  constructor: row('Split the goal', 'split'),
  rw: row('Rewrite', 'state', 'Rewriting', ' with '),
  rewrite: row('Rewrite', 'state', 'Rewriting', ' with '),
  simp: row('Simplify', 'state', 'Simplifying', ' with '),
  simpa: row('Simplify', 'state', 'Simplifying', ' with '),
  simp_all: row('Simplify', 'state', 'Simplifying', ' with '),
  dsimp: row('Unfold definitions', 'state', 'Unfolding definitions', ' with '),
  unfold: row('Unfold definitions', 'state', 'Unfolding definitions', ' with '),
  show: row('Restate the goal', 'state', 'Restating the goal', ' with '),
  change: row('Restate the goal', 'state', 'Restating the goal', ' with '),
  omega: row('Use arithmetic', 'state', 'By arithmetic', ' from '),
  linarith: row('Use arithmetic', 'state', 'By arithmetic', ' from '),
  nlinarith: row('Use arithmetic', 'state', 'By arithmetic', ' from '),
  ring: row('Calculate', 'state', 'By direct calculation', ' from '),
  norm_num: row('Calculate', 'state', 'By direct calculation', ' from '),
  decide: row('Calculate', 'state', 'By direct calculation', ' from '),
  rfl: row('Use reflexivity', 'state', 'By reflexivity', ' and '),
  calc: row('Chain relations', 'state', 'By a chain of relations', ' using '),
  subst: row('Substitute', 'subst', 'Substituting', ' with '),
  induction: row('Argue by induction', 'induction'),
  cases: row('Split into cases', 'cases'),
  by_cases: row('Split into cases', 'cases'),
  split: row('Split into cases', 'cases'),
  match: row('Split into cases', 'cases'),
  sorry: row('Gap', 'gap'),
  admit: row('Gap', 'gap'),
}

/** Display labels only. `reasons` always keeps the Lean name. */
export const glossary: Record<string, string> = {
  'Classical.not_forall': 'the negation of a universal statement',
  'Classical.byContradiction': 'classical logic',
  'Nat.dvd_add_right': 'divisibility of sums',
  'Nat.dvd_mul_left': 'divisibility of products',
  'Nat.dvd_mul_right': 'divisibility of products',
  'Nat.dvd_refl': 'reflexivity of divisibility',
  'Nat.dvd_trans': 'transitivity of divisibility',
  'Nat.eq_zero_of_zero_dvd': 'the fact that zero divides only zero',
  'Nat.le_of_dvd': 'the bound on divisors',
  'Nat.lt_of_lt_of_le': 'transitivity of the order',
  'Nat.lt_of_not_le': 'the ordering of the naturals',
  'Nat.mul_pos': 'positivity of products',
  'Nat.succ_le_succ': 'monotonicity of the successor',
  'Nat.succ_pos': 'positivity of successors',
}

const plumbing = new Set([
  'Iff.mp', 'Iff.mpr', 'And.left', 'And.right', 'And.intro', 'Eq.symm', 'Eq.trans', 'Eq.mp', 'Eq.mpr',
  'congr', 'congrArg', 'congrFun', "congrFun'", 'implies_congr', 'forall_congr', 'eq_self', 'eq_true',
  'eq_false', 'of_eq_true', 'of_decide_eq_true', 'of_decide_eq_false', 'Decidable.byContradiction',
  'id', 'trivial', 'absurd',
])
const hidden = (lemma: string) =>
  plumbing.has(lemma) || /(^|\.)(_proof_|_simp_|_private)/.test(lemma) || lemma === 'sorryAx'

const lemmaLabel = (lemma: string) => {
  if (Object.hasOwn(glossary, lemma)) return glossary[lemma]
  const equation = /^(.+)\.eq_(\d+|def)$/.exec(lemma)
  return equation ? `the definition of \`${equation[1]}\`` : `\`${lemma}\``
}

const list = (items: string[]) =>
  items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
const unique = <T>(items: T[]) => [...new Set(items)]
const inaccessible = (name: string) => name.includes('._@') || name.includes('✝')
const shortName = (name: string) => inaccessible(name) ? name.split(/\._@|✝/)[0] + '✝' : name

// Goals such as `Nat` or `a < ?m` ask for a value that is still undecided, not for a proof.
const undecided = (goal: RichGoal) =>
  /(^|[\s(⟨[])\?\w/.test(goal.target) || /^(Nat|Int|Bool|String|Type|Prop|Sort|Unit|ℕ|ℤ|ℚ|ℝ|List [\w.]+)$/.test(goal.target)
const isFalse = (goal: RichGoal) => goal.target === 'False'

/** The keyword that starts the step, if Lean's syntax kind agrees. Rules out `simp <;> omega`, bullets and wrappers. */
function keywordOf(step: TraceStep): string {
  const word = /^[a-z_]+'?/.exec(step.src)?.[0] ?? ''
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  return word && plain(step.kind).includes(plain(word)) ? word : ''
}

/** The one goal a step worked on and the goals it became; null if that is unclear. */
function transition(step: TraceStep): { focus: RichGoal; goals: RichGoal[] } | null {
  const kept = (goal: RichGoal, others: RichGoal[]) => others.some(o => o.id === goal.id)
  const changed = step.before.filter(g => !kept(g, step.after))
  if (changed.length === 1) return { focus: changed[0], goals: step.after.filter(g => !kept(g, step.before)) }
  // `change` can keep the goal's ID.
  if (changed.length === 0 && step.before.length === 1 && step.after.length === 1) {
    return { focus: step.before[0], goals: step.after }
  }
  return null
}

/** Hypotheses of `goal` that `focus` lacks. One re-created with the same name and type is not new. */
function added(focus: RichGoal, goal: RichGoal): RichHyp[] {
  const remaining = new Set(goal.hyps.map(h => h.id))
  return goal.hyps.filter(h => !focus.hyps.some(old =>
    old.name === h.name && old.type === h.type && (old.id === h.id || !remaining.has(old.id))))
}

/** The variable or fact a structured tactic names, such as n in `induction n with`. */
function subject(step: TraceStep, focus: RichGoal): RichHyp | undefined {
  const name = /^[a-z_]+\s+(?:[^\s:]+\s*:\s*)?([^\s(),:⟨⟩]+)(?=\s+(?:with|using|generalizing)\b|\s*$)/.exec(step.src)?.[1]
  const found = focus.hyps.filter(h => h.name === name)
  return found.length === 1 ? found[0] : undefined
}

/**
 * Words one step from its recorded goals and proof-term evidence. Source text only identifies the
 * tactic, its named subject, a variable given as witness, and `sorry`.
 */
export function describe(step: TraceStep, formula: (expr: Expr) => string): Description {
  const legacy = explain(step, (goal, h) => formula(h ? (h as RichHyp).typeExpr : (goal as RichGoal).targetExpr))
  if (legacy.covered && step.usesFactIds.length === step.usesFacts.length &&
      step.usesFactIds.every(id => legacy.evidence.some(h => (h as RichHyp).id === id))) {
    return { ...legacy, evidence: legacy.evidence as RichHyp[], reasons: [...step.usesFacts] }
  }

  const keyword = keywordOf(step)
  const template = Object.hasOwn(templates, keyword) ? templates[keyword] : undefined
  const moved = transition(step)
  if (!moved) {
    return {
      title: 'Unexplained step', covered: false, evidence: [], reasons: [],
      sentence: 'This Lean step changes the proof state in a way no template covers.',
    }
  }
  const { focus, goals } = moved

  const show = (h: RichHyp) => formula(h.typeExpr)
  const goalText = (g: RichGoal) => isFalse(g) ? 'a contradiction' : formula(g.targetExpr)
  const toShow = (gs: RichGoal[]) =>
    gs.length === 1 && isFalse(gs[0]) ? 'reach a contradiction' : `show ${list(gs.map(g => formula(g.targetExpr)))}`
  const mustShow = (g: RichGoal) => `we must ${toShow([g])}`
  const fresh = goals.map(g => added(focus, g))
  const targetChanged = goals.some(g => g.target !== focus.target)

  // Facts must resolve by ID and agree with the recorded names, or the evidence is ambiguous.
  const found = unique(step.usesFactIds).map(id => focus.hyps.find(h => h.id === id))
  const used = found.filter(h => h !== undefined)
  const names = new Set(used.map(h => h.name))
  const ambiguous = used.length !== found.length || names.size !== new Set(step.usesFacts).size ||
    step.usesFacts.some(name => !names.has(name))
  const lemmas = unique(step.usesLemmas).filter(l => !hidden(l))

  const result = (title: string, sentence: string, extra: RichHyp[] = [], covered = true): Description => ({
    title, sentence, covered,
    evidence: unique([...(ambiguous ? [] : used), ...extra]),
    reasons: ambiguous ? [] : [...names, ...lemmas],
  })

  const fallback = (): Description => {
    const facts = fresh.flat().filter(h => h.isProp)
    const tactic = /^[^\s(){}[\]⟨⟩;]+/.exec(step.src)?.[0] ?? 'tactic'
    const old = formula(focus.targetExpr)
    const sentence = `The Lean step \`${tactic}\` ` + (
      goals.length === 0 ? `closes the goal ${old}.`
      : targetChanged || goals.length > 1
        ? `reduces ${old} to ${list(goals.map(g => formula(g.targetExpr)))}` +
          (facts.length ? ', with changes to the available facts.' : '.')
      : facts.length ? `adds ${list(facts.map(show))}.`
      : `leaves the goal ${old} in place.`)
    return result('Unexplained step', sentence, facts, false)
  }

  // Structured tactics report everything used inside their branches, so claim none of it here.
  const structural = (sentence: string, about: RichHyp[]): Description =>
    ({ title: template!.title, sentence, covered: true, evidence: about, reasons: [] })

  if (!template || [focus, ...goals].some(undecided)) return fallback()
  const { title, mode } = template

  if (mode === 'gap') {
    return goals.length ? fallback()
      : result(title, `Gap: the Lean proof leaves ${formula(focus.targetExpr)} unproved.`)
  }

  if (mode === 'induction') {
    const on = subject(step, focus)
    const strong = /\busing\s+Nat\.(strongRecOn|strong_induction_on)\b/.test(step.src) ? 'strong ' : ''
    return structural(`We prove ${goalText(focus)} by ${strong}induction${on ? ` on ${shortName(on.name)}` : ''}.`, on ? [on] : [])
  }

  if (mode === 'cases' && goals.length === 0 && /\bwith\b/.test(step.src)) {
    const on = subject(step, focus)
    return structural(`We argue by cases${on ? ` on ${on.isProp ? show(on) : shortName(on.name)}` : ''}.`, on ? [on] : [])
  }

  if (/\b(sorry|admit)\b/.test(step.src) || step.usesLemmas.includes('sorryAx')) {
    const facts = fresh.flat().filter(h => h.isProp)
    const what = facts.length && goals.length === 1 ? `${list(facts.map(show))} is stated, but part of its proof is missing`
      : 'part of this step is left unproved'
    return result('Gap', `Gap: ${what}.`, facts)
  }

  if (ambiguous) return fallback()

  const factLabel = (h: RichHyp) =>
    inaccessible(h.name) || focus.hyps.filter(o => o.name === h.name).length > 1 ? show(h) : h.name
  const lead = (facts: RichHyp[], start = template.lead): string => {
    // Automation can report dozens of lemmas. `reasons` keeps them all.
    const labels = unique(lemmas.map(lemmaLabel))
    const all = [...facts.map(factLabel), ...(labels.length > 3 ? [`${labels.length} lemmas`] : labels)]
    if (all.length) return `${start}${template.join}${list(all)}, `
    return start === 'By' ? '' : `${start}, `
  }
  const sentence = (text: string) => result(title, `${text[0].toUpperCase()}${text.slice(1)}.`, fresh.flat())

  const conclude = () => isFalse(focus) ? 'we reach a contradiction' : `we conclude ${formula(focus.targetExpr)}`

  if ((mode === 'cases' || keyword === 'obtain' || keyword === 'rcases') && goals.length > 1) {
    const on = subject(step, focus)
    const byProp = keyword === 'by_cases' || on?.isProp
    const listed = byProp && !targetChanged && fresh.every(hs => hs.length === 1 && hs[0].isProp)
    return sentence(`${lead(used)}we consider ${goals.length} cases` +
      (listed ? `: ${fresh.map(hs => show(hs[0])).join('; or ')}` : ''))
  }

  if (goals.length === 0) {
    const start = mode === 'witness' ? 'with the witness given in the Lean step, ' : ''
    const by = lead(used)
    return sentence(start + (start ? by.replace(/^By/, 'by') : by) + conclude())
  }

  if (mode === 'split') {
    if (fresh.flat().length) return fallback()
    return sentence(goals.length === 1 ? `${lead(used)}it suffices to ${toShow(goals)}`
      : `${lead(used)}we prove ${list(goals.map(goalText))} separately`)
  }

  if (mode === 'suffices' || mode === 'witness') {
    if (fresh.flat().length) {
      // `apply ... at h` works forward from a fact.
      if (keyword !== 'apply' || targetChanged || goals.length > 1) return fallback()
    } else {
      const existential = focus.targetExpr.head === 'Exists' || focus.target.startsWith('∃')
      const opening = /^(?:refine'?\s*⟨|use\s+|exists\s+)\s*([^\s,⟩]+)\s*(,|⟩|$)/.exec(step.src)
      const given = mode === 'witness' || /^refine'?\s*⟨(?!\s*\?)/.test(step.src)
      if (existential && given) {
        const named = focus.hyps.filter(h => !h.isProp && h.name === opening?.[1])
        const witness = named.length === 1 ? shortName(named[0].name) : 'the witness given in the Lean step'
        const rest = lead(used).replace(/^By/, 'by')
        return result('Give a witness',
          `We claim ${witness} works; ${rest}it remains to ${toShow(goals)}.`,
          named.length === 1 ? named : [])
      }
      return sentence(`${lead(used)}it suffices to ${toShow(goals)}`)
    }
  }

  // Every remaining template describes a single resulting goal, except a rewrite with side conditions.
  if (goals.length > 1) {
    if (fresh.flat().length || (keyword !== 'rw' && keyword !== 'rewrite')) return fallback()
    return sentence(`${lead(used)}we must ${toShow(goals)}`)
  }
  const goal = goals[0]
  const facts = fresh[0].filter(h => h.isProp)
  const objects = fresh[0].filter(h => !h.isProp).map(h => shortName(h.name))
  const lost = focus.hyps.filter(old => !goal.hyps.some(h => h.id === old.id))

  if (mode === 'intro') {
    if (!fresh[0].length || lost.length) return fallback()
    const parts: string[] = []
    if (objects.length) parts.push(`Let ${list(objects)} be arbitrary.`)
    // Only the last fact, and only if it comes last, is assumed for contradiction.
    const contrary = isFalse(goal) && fresh[0].at(-1)!.isProp
    const assumed = contrary ? facts.slice(0, -1) : facts
    if (assumed.length) parts.push(`Assume ${list(assumed.map(show))}.`)
    parts.push(contrary ? `Suppose, for contradiction, that ${show(facts.at(-1)!)}.`
      : mustShow(goal).replace(/^we/, 'We') + '.')
    return result(title, parts.join(' '), fresh[0])
  }

  // A fact replaced under its own name was rewritten, so it is the object of the step, not a reason.
  const replaced = ['Rewriting', 'Simplifying'].includes(template.lead)
    ? used.filter(old => lost.includes(old) && facts.some(h => h.name === old.name)) : []
  const equation = mode === 'subst' ? used.filter(h => lost.includes(h) && !goal.hyps.some(n => n.name === h.name)) : []
  let start = lead(mode === 'subst' ? equation : used.filter(h => !replaced.includes(h)))
  if (replaced.length) {
    start = start.replace(/^\w+/, verb => `${verb} ${list(replaced.map(factLabel))}`)
  }

  const effects: string[] = []
  if (objects.length && facts.length) {
    effects.push(`there ${objects.length > 1 ? 'are' : 'is'} ${list(objects)} such that ${list(facts.map(show))}`)
  } else if (objects.length) effects.push(`we introduce ${list(objects)}`)
  else if (facts.length) effects.push(`we have ${list(facts.map(show))}`)
  if (targetChanged || !effects.length) effects.push(mustShow(goal))
  return sentence(start + effects.join('; '))
}
