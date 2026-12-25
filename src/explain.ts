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
  sentence: string
}

// shortcut: match this sample exactly, use expression trees when the extractor supplies them.
const templates: Template[] = [
  {
    tactic: 'intro x y h',
    before: [statement, '∀ (x y : A), g (f x) = g (f y) → x = y'],
    after: [full, 'x = y'],
    fact: null,
    title: 'Introduce the variables',
    sentence: 'Let x and y be elements of A, and assume g(f(x)) = g(f(y)). We must show x = y.',
  },
  {
    tactic: 'apply hf',
    before: [full, 'x = y'],
    after: [full, 'f x = f y'],
    fact: 'hf',
    title: 'Apply the injectivity of f',
    sentence: 'Since f is injective, it suffices to show that f(x) = f(y).',
  },
  {
    tactic: 'apply hg',
    before: [full, 'f x = f y'],
    after: [full, 'g (f x) = g (f y)'],
    fact: 'hg',
    title: 'Apply the injectivity of g',
    sentence: 'Since g is injective, it suffices to show that g(f(x)) = g(f(y)).',
  },
  {
    tactic: 'exact h',
    before: [full, 'g (f x) = g (f y)'],
    after: null,
    fact: 'h',
    title: 'Close the goal with h',
    sentence: 'The goal g(f(x)) = g(f(y)) is exactly our assumption h.',
  },
]

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

// Comparing the whole context also rules out shadowed or duplicate names.
const matches = (goals: Goal[], expected: Template['after']) =>
  expected === null
    ? goals.length === 0
    : goals.length === 1 && goals[0].target === expected[1] &&
      same(goals[0].hyps.map(h => `${h.isProp ? 'prop' : 'object'} ${h.name} : ${h.type}`), expected[0])

export function explain(step: PlanStep): Explanation {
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
  return { title: t.title, sentence: t.sentence, covered: true, evidence }
}
