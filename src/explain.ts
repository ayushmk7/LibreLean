import type { PlanStep } from './plan.ts'
import type { Goal, Hyp } from './schema.ts'

export type Explanation = { title: string; sentence: string; covered: boolean; evidence: Hyp[] }

// Exact Lean text for the inj_comp sample: "name : type", with objects and propositions marked apart.
const statement = [
  'object A : Type', 'object B : Type', 'object C : Type',
  'object f : A → B', 'object g : B → C',
  'prop hf : ∀ (x y : A), f x = f y → x = y',
  'prop hg : ∀ (x y : B), g x = g y → x = y',
]
const introduced = ['object x : A', 'object y : A', 'prop h : g (f x) = g (f y)']
const full = [...statement, ...introduced]

type Template = {
  tactic: string
  before: [hyps: string[], target: string]
  after: [hyps: string[], target: string] | null // null = the step closes the goal
  fact: string | null // null = the step introduces its evidence
  title: string
  sentence: (goal: string, assumption: string) => string
  review: { by: string | null; at: string | null }
}

// The injectivity wording requires this exact context and goal direction.
const templates: Template[] = [
  {
    tactic: 'intro x y h',
    before: [statement, '∀ (x y : A), g (f x) = g (f y) → x = y'],
    after: [full, 'x = y'],
    fact: null,
    title: 'Introduce the variables',
    sentence: (g, h) => `Let x and y be elements of A, and assume ${h}. We must show ${g}.`,
    review: { by: null, at: null },
  },
  {
    tactic: 'apply hf',
    before: [full, 'x = y'],
    after: [full, 'f x = f y'],
    fact: 'hf',
    title: 'Apply the injectivity of f',
    sentence: g => `Since f is injective, it suffices to show that ${g}.`,
    review: { by: null, at: null },
  },
  {
    tactic: 'apply hg',
    before: [full, 'f x = f y'],
    after: [full, 'g (f x) = g (f y)'],
    fact: 'hg',
    title: 'Apply the injectivity of g',
    sentence: g => `Since g is injective, it suffices to show that ${g}.`,
    review: { by: null, at: null },
  },
  {
    tactic: 'exact h',
    before: [full, 'g (f x) = g (f y)'],
    after: null,
    fact: 'h',
    title: 'Close the goal with h',
    sentence: g => `The goal ${g} is exactly our assumption h.`,
    review: { by: null, at: null },
  },
]

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

// Comparing the whole context also rules out shadowed or duplicate names.
const matches = (goals: Goal[], expected: Template['after']) =>
  expected === null
    ? goals.length === 0
    : goals.length === 1 && goals[0].target === expected[1] &&
      same(goals[0].hyps.map(h => `${h.isProp ? 'prop' : 'object'} ${h.name} : ${h.type}`), expected[0])

export function explain(step: PlanStep, render?: (goal: Goal, assumption?: Hyp) => string): Explanation {
  const t = templates.find(t =>
    t.tactic === step.src && step.kind === 'Lean.Parser.Tactic.' + t.tactic.split(' ')[0] &&
    matches(step.before, t.before) && matches(step.after, t.after) &&
    same(step.usesFacts, t.fact === null ? [] : [t.fact]) && step.usesLemmas.length === 0)
  if (!t) {
    return {
      title: 'Unexplained step',
      sentence: 'No matching template. Inspect the Lean proof state below.',
      covered: false,
      evidence: [],
    }
  }
  const evidence = t.fact === null
    ? step.after[0].hyps.slice(statement.length)
    : step.before[0].hyps.filter(h => h.name === t.fact)
  const focus = step.after[0] ?? step.before[0]
  const original = (text: string) => text === 'f x = f y' ? 'f(x) = f(y)' :
    text === 'g (f x) = g (f y)' ? 'g(f(x)) = g(f(y))' : text
  const show = render ?? ((g, h) => original(h?.type ?? g.target))
  const sentence = t.sentence(show(focus), t.fact === null ? show(focus, evidence[2]) : '')
  return { title: t.title, sentence, covered: true, evidence }
}
