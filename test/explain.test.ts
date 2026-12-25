import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { explain } from '../src/explain.ts'
import { plan, type PlanStep } from '../src/plan.ts'
import { parseSteps, type Goal } from '../src/schema.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const records = () => parseSteps(
  JSON.parse(read('proofs/samples/Sample.baseline.json')), read('proofs/samples/Sample.lean'))
const steps = () => plan(records(), 'inj_comp').steps
const [INTRO, APPLY_HF, APPLY_HG, EXACT] = [0, 1, 2, 3]

const goals = (s: PlanStep): Goal[] => [...s.before, ...s.after]
const setType = (s: PlanStep, name: string, type: string) => {
  for (const g of goals(s)) for (const h of g.hyps) if (h.name === name) h.type = type
}
const reverse = (s: PlanStep) => { [s.before, s.after] = [s.after, s.before] }

test('each original step is covered, with its own facts and resulting goal', () => {
  const expected = [
    { names: ['x', 'y', 'h'], goal: 'x = y' },
    { names: ['hf'], goal: 'f(x) = f(y)' },
    { names: ['hg'], goal: 'g(f(x)) = g(f(y))' },
    { names: ['h'], goal: 'assumption h' },
  ]
  for (const [i, step] of steps().entries()) {
    const { names, goal } = expected[i]
    const result = explain(step)
    assert.equal(result.covered, true, step.src)
    assert.ok(result.title.trim(), step.src)
    const hyps = (step.after[0] ?? step.before[0]).hyps
    assert.deepEqual(result.evidence, names.map(n => hyps.find(h => h.name === n)), step.src)
    assert.ok(result.sentence.includes(goal), step.src)
    if (step.usesFacts.length) assert.deepEqual(result.evidence.map(h => h.name), step.usesFacts)
  }
})

const mutations: [string, number, (s: PlanStep) => void][] = [
  ['intro reversed', INTRO, reverse],
  ['apply hf reversed', APPLY_HF, reverse],
  ['apply hg reversed', APPLY_HG, reverse],
  ['exact leaves its goal open', EXACT, s => { s.after = structuredClone(s.before) }],
  ['apply closes the goal', APPLY_HF, s => { s.after = [] }],

  ['hf is the converse', APPLY_HF, s => setType(s, 'hf', '∀ (x y : A), x = y → f x = f y')],
  ['hg is the converse', APPLY_HG, s => setType(s, 'hg', '∀ (x y : B), x = y → g x = g y')],
  ['h does not match the goal', EXACT, s => setType(s, 'h', 'g (f y) = g (f x)')],
  ['introduced h differs from the premise', INTRO, s => setType(s, 'h', 'f x = f y')],
  ['intro changes the conclusion', INTRO, s => { s.after[0].target = 'y = x' }],
  ['apply hf reaches the wrong goal', APPLY_HF, s => { s.after[0].target = 'f y = f x' }],
  ['apply hg starts from the wrong goal', APPLY_HG, s => { s.before[0].target = 'f y = f x' }],
  ['fact is not a proposition', APPLY_HF, s => {
    for (const g of goals(s)) for (const h of g.hyps) if (h.name === 'hf') h.isProp = false
  }],

  ['apply reports no fact', APPLY_HF, s => { s.usesFacts = [] }],
  ['exact reports no fact', EXACT, s => { s.usesFacts = [] }],
  ['reported fact is absent', APPLY_HG, s => {
    for (const g of goals(s)) g.hyps = g.hyps.filter(h => h.name !== 'hg')
  }],
  ['reported fact differs from the source', APPLY_HF, s => { s.usesFacts = ['hg'] }],
  ['source differs from the reported fact', EXACT, s => { s.src = 'exact hf' }],
  ['more facts reported than the step explains', APPLY_HF, s => { s.usesFacts = ['hf', 'hg'] }],
  ['fact name is shadowed', APPLY_HF, s => {
    for (const g of goals(s)) g.hyps.push({ name: 'hf', type: 'x = y', isProp: true })
  }],
  ['introduced name is shadowed', INTRO, s => {
    s.after[0].hyps.push({ name: 'h', type: 'x = y', isProp: true })
  }],
  ['introduced h is missing', INTRO, s => {
    s.after[0].hyps = s.after[0].hyps.filter(h => h.name !== 'h')
  }],

  ['no goal before', APPLY_HF, s => { s.before = [] }],
  ['two goals before', EXACT, s => { s.before.push(structuredClone(s.before[0])) }],
  ['two goals after', APPLY_HG, s => { s.after.push(structuredClone(s.after[0])) }],
  ['unknown tactic', EXACT, s => { s.kind = 'Lean.Parser.Tactic.mystery'; s.src = 'mystery h' }],
]

for (const [name, index, mutate] of mutations) {
  test(`not covered: ${name}`, () => {
    const step = steps()[index]
    const original = explain(step).sentence
    mutate(step)
    const result = explain(step)
    assert.equal(result.covered, false)
    assert.deepEqual(result.evidence, [])
    assert.ok(result.title.trim())
    assert.ok(result.sentence.trim())
    assert.notEqual(result.sentence, original, 'fallback repeats the original claim')
  })
}

test('every sample record gives known evidence or an empty fallback', () => {
  for (const [rawIndex, record] of records().entries()) {
    const step = { ...record, rawIndex }
    const { covered, evidence } = explain(step)
    const label = `record ${rawIndex}: ${record.kind}`
    if (!covered) assert.deepEqual(evidence, [], label)
    const known = new Set(goals(step).flatMap(g => g.hyps).map(h => JSON.stringify([h.name, h.type, h.isProp])))
    for (const h of evidence) assert.ok(known.has(JSON.stringify([h.name, h.type, h.isProp])), label)
  }
})

test('explaining is repeatable and leaves the step alone', () => {
  for (const step of steps()) {
    const before = structuredClone(step)
    const first = explain(step)
    assert.deepEqual(explain(step), first)
    assert.deepEqual(step, before)
  }
})
