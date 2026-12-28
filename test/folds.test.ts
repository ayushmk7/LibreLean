import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { outline, type OutlineStep } from '../src/folds.ts'
import type { RichGoal, RichHyp } from '../src/rich.ts'
import type { Goal, Step } from '../src/schema.ts'

const hyp = (id: string, name = id, type = `${name} holds`): RichHyp =>
  ({ id, name, type, isProp: true, typeExpr: { text: type } })
const goal = (id: string, target = 'Q', hyps: RichHyp[] = [], head?: string): RichGoal =>
  ({ id, tag: '', target, targetExpr: { text: target, head }, hyps })

let raw = 0
const step = (src: string, over: Partial<OutlineStep> = {}): OutlineStep => {
  const rawIndex = raw++
  return {
    decl: 't', kind: 'k', src, startPos: 0, endPos: 0, before: [goal('g')], after: [goal(`g${rawIndex}`)],
    usesLemmas: [], usesFacts: [], usesFactIds: [], parentIndex: null,
    rawIndex, parent: null, depth: 0, branch: '', newFacts: [], covered: true, ...over,
  }
}
const using = (...facts: RichHyp[]) => ({
  before: [goal('g', 'Q', facts)], usesFacts: facts.map(f => f.name), usesFactIds: facts.map(f => f.id),
})
const folded = (steps: OutlineStep[]) => outline(steps).map(d => d.folded)

// The saved baseline predates the rich format. No fact in these theorems is shadowed by one of the
// same name and type, so the pair can stand in for an ID here.
const wrapper = /byTactic|tacticSeq|cdotTk|^(by|null|ident|«;»|«\]»)$/
const id = (h: { name: string; type: string }) => `${h.name} : ${h.type}`
function sample(decl: string): OutlineStep[] {
  const all: Step[] = JSON.parse(readFileSync(new URL('../proofs/samples/Sample.baseline.json', import.meta.url), 'utf8'))
  const rich = (g: Goal): RichGoal => ({
    ...g,
    targetExpr: { text: g.target, head: g.target === 'False' ? 'False' : g.target.startsWith('∃') ? 'Exists' : undefined },
    hyps: g.hyps.map(h => ({ ...h, id: id(h), typeExpr: { text: h.type } })),
  })
  const steps: OutlineStep[] = []
  for (const [rawIndex, s] of all.entries()) {
    if (s.decl !== decl || wrapper.test(s.kind)) continue
    const parent = steps.findLast(p => p.startPos <= s.startPos && s.endPos <= p.endPos)
    const before = s.before.map(rich)
    const after = s.after.map(rich)
    const known = new Set(before.flatMap(g => g.hyps).map(h => h.id))
    const tag = s.before[0].tag.split('.')[0]
    steps.push({
      ...s, before, after, rawIndex, covered: true, parentIndex: null,
      usesFactIds: s.usesFacts.map(n => before.flatMap(g => g.hyps).findLast(h => h.name === n)!.id),
      parent: parent?.rawIndex ?? null, depth: parent ? parent.depth + 1 : 0,
      branch: tag === '[anonymous]' ? '' : tag,
      newFacts: after.flatMap(g => g.hyps).filter(h => h.isProp && !known.has(h.id)),
    })
  }
  return steps
}

test('exists_prime_gt keeps the argument and links hp and h4 to their steps', () => {
  const steps = sample('exists_prime_gt')
  const result = outline(steps)
  assert.deepEqual(steps.filter((_, i) => !result[i].folded).map(s => s.src.split(' ').slice(0, 2).join(' ')),
    ['have h2', 'obtain ⟨p,', 'refine ⟨p,', 'intro hle', 'have h1', 'have h3', 'have h4'])
  const last = steps.findIndex(s => s.src === 'exact absurd hp.1 (by omega)')
  assert.deepEqual(result[last].dependencies.map(d => [d.name, steps[d.from].src.slice(0, 7), d.folded]).sort(),
    [['h4', 'have h4', false], ['hp', 'obtain ', false]])
})

test('sample inductions keep every case, and link ih to the induction', () => {
  for (const [decl, cases] of [['fact_pos', ['zero', 'succ']], ['len_app', ['nil', 'cons']], ['dvd_fact', ['zero', 'succ', 'pos', 'neg']]] as const) {
    const steps = sample(decl)
    const result = outline(steps)
    assert.equal(result.length, steps.length)
    assert.equal(result[0].folded, false)
    for (const name of cases) {
      assert.ok(steps.some((s, i) => s.branch === name && !result[i].folded), `${decl}: ${name} is hidden`)
    }
    const ih = result.flatMap(d => d.dependencies).filter(d => d.name === 'ih')
    assert.ok(ih.length)
    for (const d of ih) assert.equal(steps[d.from].src.split(' ')[0], 'induction')
  }
})

test('a direct proof folds completely but keeps an entry and links for each step', () => {
  const steps = sample('inj_comp')
  const result = outline(steps)
  assert.deepEqual(result.map(d => d.folded), [true, true, true, true])
  assert.deepEqual(result[3].dependencies,
    [{ name: 'h', type: 'g (f x) = g (f y)', from: 0, folded: true }])
})

test('a visible step reports the folded fact it uses', () => {
  const h = hyp('f1', 'h', 'p ∣ n !')
  const result = outline([step('intro h', { newFacts: [h] }), step('have k := foo h', using(h))])
  assert.deepEqual(result, [
    { folded: true, dependencies: [] },
    { folded: false, dependencies: [{ name: 'h', type: 'p ∣ n !', from: 0, folded: true }] },
  ])
})

test('shadowed names are linked by ID', () => {
  const old = hyp('f1', 'h', 'A')
  const recent = hyp('f2', 'h', 'B')
  const result = outline([
    step('intro h', { newFacts: [old] }),
    step('intro h', { before: [goal('g', 'Q', [old])], newFacts: [recent] }),
    step('exact foo', { ...using(old, recent), usesFacts: ['h'], usesFactIds: ['f1'] }),
  ])
  assert.deepEqual(result[2].dependencies, [{ name: 'h', type: 'A', from: 0, folded: true }])
})

test('unresolved facts are errors, not guesses', () => {
  const h = hyp('f1', 'h')
  const intro = step('intro h', { newFacts: [h] })
  assert.throws(() => outline([intro, step('exact h', { ...using(h), usesFactIds: [] })]), /no ID for used fact h/)
  assert.throws(() => outline([intro, step('exact h', { ...using(h), usesFactIds: ['f9'] })]), /f9/)
})

test('facts from the theorem statement have no producing step', () => {
  assert.deepEqual(outline([step('exact h', using(hyp('f1', 'h')))])[0].dependencies, [])
})

test('a fact used twice keeps its step, but a nested use is not counted twice', () => {
  const h = hyp('f1', 'h')
  const intro = step('intro h', { newFacts: [h] })
  assert.deepEqual(folded([intro, step('apply a h', using(h)), step('exact b h', using(h))]), [false, true, true])

  const outer = step('exact c (by omega)', using(h))
  const inner = step('omega', { ...using(h), parent: outer.rawIndex, depth: 1 })
  assert.deepEqual(folded([intro, outer, inner]), [true, true, true])
})

test('a goal carried over from another branch is not a new fact', () => {
  const e = hyp('f1', 'e')
  const open = [goal('a'), goal('b', 'Q', [e])]
  const result = outline([
    step('by_cases e : P', { after: open, newFacts: [e] }),
    step('· simp', { before: open, after: [open[1]], branch: 'pos', newFacts: [e] }),
    step('exact e', { ...using(e), branch: 'neg' }),
  ])
  assert.equal(result[2].dependencies[0].from, 0)
})

const guards: [string, OutlineStep][] = [
  ['uncovered step', step('mystery', { covered: false })],
  ['sorry', step('sorry', { after: [] })],
  ['sorry inside a term', step('exact foo (sorry)', { after: [] })],
  ['admit', step('admit', { after: [] })],
  ['have', step('have h := foo')],
  ['have with a pattern', step('have ⟨x, hx⟩ := foo')],
  ['obtain', step('obtain ⟨x, hx⟩ := foo')],
  ['induction', step('induction n with', { after: [] })],
  ["cases'", step("cases' h with a b")],
  ['several new goals', step('constructor', { after: [goal('a'), goal('b')] })],
  ['intro for a contradiction', step('intro h', { before: [goal('g', '¬P', [], 'Not')], after: [goal('a', 'False', [], 'False')] })],
  ['by_contra', step('by_contra h')],
  ['proof by contradiction in a term', step('exact foo', { usesLemmas: ['Classical.byContradiction'] })],
  ['witness', step('refine ⟨p, ?_⟩', { before: [goal('g', '∃ x, P x', [], 'Exists')] })],
  ['witness with an equal goal left', step('exact ⟨n, h⟩', {
    before: [goal('g', '∃ x, P x', [], 'Exists'), goal('b', '∃ x, P x', [], 'Exists')],
    after: [goal('b', '∃ x, P x', [], 'Exists')],
  })],
  ['witness inside a conjunction', step('exact ⟨a, p, h⟩', {
    before: [{ ...goal('g', 'A ∧ ∃ x, P x'), targetExpr: { text: 'A ∧ ∃ x, P x', head: 'And', args: [{ text: 'A' }, { text: '∃ x, P x', head: 'Exists' }] } }],
    after: [],
  })],
  ['use', step('use p')],
  ['first step of a case', step('omega', { branch: 'zero', after: [] })],
]
for (const [name, guarded] of guards) {
  test(`never folded: ${name}`, () => assert.deepEqual(folded([guarded]), [false]))
}

test('ordinary steps fold, including names that only resemble guards', () => {
  for (const src of ['simp', 'rw [h]', 'exact sorry_free', 'user_tac', 'cases_like', 'exact foo.admit']) {
    assert.deepEqual(folded([step(src)]), [true], src)
  }
  const False = [goal('a', 'False', [], 'False')]
  assert.deepEqual(folded([step('simp at h', { before: [goal('g', 'False', [], 'False')], after: False })]), [true])
})

test('each case stays visible at its first step only', () => {
  const at = (branch: string) => step('simp', { branch })
  assert.deepEqual(folded([at('zero'), at('zero'), at('succ'), at('succ')]), [false, true, false, true])
})

test('a guard deep inside a side proof keeps every enclosing step visible', () => {
  const outer = step('exact a (by simp)')
  const middle = step('simp', { parent: outer.rawIndex, depth: 1 })
  const inner = step('sorry', { parent: middle.rawIndex, depth: 2 })
  const sibling = step('omega', { parent: outer.rawIndex, depth: 1 })
  assert.deepEqual(folded([outer, middle, inner, sibling]), [false, false, false, true])
})

test('broken nesting is rejected', () => {
  const s = step('simp')
  assert.throws(() => outline([s, s]), /Duplicate/)
  assert.throws(() => outline([step('simp', { parent: 99999 })]), /not an earlier step/)
})

test('outlining is repeatable and leaves its input alone', () => {
  const steps = sample('exists_prime_factor')
  const before = structuredClone(steps)
  const first = outline(steps)
  assert.deepEqual(outline(steps), first)
  assert.deepEqual(steps, before)
  assert.deepEqual(outline([]), [])
})
