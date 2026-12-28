import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { RichGoal, RichHyp, RichStep } from '../src/rich.ts'
import type { Goal, Step } from '../src/schema.ts'
import { trace } from '../src/trace.ts'

const baseline: Step[] = JSON.parse(readFileSync(new URL('../proofs/samples/Sample.baseline.json', import.meta.url), 'utf8'))

// The baseline has no tree links or fact ids. Sample.lean never shadows, so name and type identify a fact,
// and the innermost enclosing span stands in for Lean's tree.
const richGoal = (g: Goal): RichGoal => ({
  ...g,
  targetExpr: { text: g.target },
  hyps: g.hyps.map(h => ({ ...h, id: `${h.name}:${h.type}`, typeExpr: { text: h.type } })),
})
const rich = (): RichStep[] => baseline.map((s, i) => {
  let parentIndex: number | null = null
  for (let p = i - 1; p >= 0 && parentIndex === null; p--) {
    const q = baseline[p]
    if (q.decl === s.decl && q.startPos <= s.startPos && q.endPos >= s.endPos) parentIndex = p
  }
  return { ...s, before: s.before.map(richGoal), after: s.after.map(richGoal), parentIndex, usesFactIds: [] }
})

const hyp = (id: string, name: string, type: string): RichHyp => ({ id, name, type, isProp: true, typeExpr: { text: type } })
const goal = (id: string, hyps: RichHyp[] = [], tag = '[anonymous]'): RichGoal =>
  ({ id, tag, target: 'p', targetExpr: { text: 'p' }, hyps })
let at = 0
const rec = (parentIndex: number | null, kind: string, src: string, before: RichGoal[], after: RichGoal[]): RichStep => ({
  decl: 't', kind: /^(null|Lean\.)/.test(kind) ? kind : `Lean.Parser.Tactic.${kind}`, src, before, after, parentIndex,
  startPos: at, endPos: at += src.length, usesLemmas: [], usesFacts: [], usesFactIds: [],
})
const shape = (steps: RichStep[], decl = 't') => trace(steps, decl).map(s => [s.rawIndex, s.parent, s.branch])
const names = (hyps: RichHyp[]) => hyps.map(h => h.name)

test('inj_comp: four steps, with intro fragments dropped', () => {
  const steps = trace(rich(), 'inj_comp')
  assert.deepEqual(steps.map(s => s.src), ['intro x y h', 'apply hf', 'apply hg', 'exact h'])
  assert.ok(steps.every(s => s.depth === 0 && s.parent === null && s.branch === ''))
  assert.deepEqual(steps.map(s => names(s.newFacts)), [['x', 'y', 'h'], [], [], []])
})

test('exists_prime_gt: nine main steps and three nested proofs', () => {
  const steps = trace(rich(), 'exists_prime_gt')
  assert.deepEqual(steps.filter(s => s.depth === 0).map(s => s.rawIndex), [110, 111, 112, 113, 114, 116, 122, 123, 129])
  assert.deepEqual(steps.filter(s => s.depth === 1).map(s => [s.src, s.parent]), [['decide', 116], ['decide', 123], ['omega', 129]])
  assert.ok(steps.every(s => s.branch === ''))
  assert.deepEqual(names(steps[1].newFacts), ['p', 'hp', 'hdvd'])
  assert.deepEqual(steps.find(s => s.rawIndex === 129)!.usesFacts.toSorted(), ['h4', 'hp'])
})

test('len_app: both induction branches, though the parent reports no goals after', () => {
  const steps = trace(rich(), 'len_app')
  assert.deepEqual(steps[0].after, [])
  assert.deepEqual(steps.map(s => [s.rawIndex, s.parent, s.depth, s.branch]), [
    [139, null, 0, ''], [144, 139, 1, 'nil'], [145, 139, 1, 'nil'],
    [149, 139, 1, 'cons'], [150, 139, 1, 'cons'], [153, 139, 1, 'cons'],
  ])
})

test('nested cases keep the outer case in the branch', () => {
  assert.deepEqual(shape(rich(), 'dvd_fact'), [
    [29, null, ''], [34, 29, 'zero'], [38, 29, 'succ'], [43, 29, 'succ.pos'],
    [45, 29, 'succ.pos'], [50, 29, 'succ.neg'], [55, 50, 'succ.neg'],
  ])
})

test('records are copied unchanged, the input is untouched and reruns match', () => {
  const input = rich()
  for (const decl of new Set(input.map(s => s.decl))) {
    const steps = trace(input, decl)
    for (const { rawIndex, parent, depth, branch, newFacts, ...record } of steps) assert.deepEqual(record, input[rawIndex])
    assert.deepEqual(trace(input, decl), steps)
  }
  assert.deepEqual(input, rich())
})

test('new facts are told apart by id, not by name', () => {
  const [a, b, c] = [hyp('1', 'h', 'p'), hyp('2', 'h', 'p'), hyp('3', 'x', 'h = h')]
  const [g1, g2, g3, g4, g5] = [
    goal('g1', [a]),
    goal('g2', [a, b]), // shadowed with the same name and type
    goal('g3', [a, b, c]),
    goal('g4', [a, b, { ...c, type: 'h✝ = h' }, hyp('4', 'y', 'q')]), // c only prints differently
    goal('g5', [{ ...a, type: 'q' }, hyp('9', 'h', 'p'), c, hyp('4', 'y', 'q')]), // a changed in place, b re-introduced
  ]
  const steps = trace([
    rec(null, 'tacticHave__', 'have h : p := h', [g1], [g2]),
    rec(null, 'tacticHave__', 'have x := rfl', [g2], [g3]),
    rec(null, 'tacticHave__', 'have y := k', [g3], [g4]),
    rec(null, 'simp', 'simp at *', [g4], [g5]),
  ], 't')
  assert.deepEqual(steps.map(s => s.newFacts.map(h => h.id)), [['2'], ['3'], ['4'], ['1']])
})

test('facts true in only one case are not reported as new', () => {
  const split = rec(null, 'rcases', 'rcases h with a | b', [goal('g')],
    [goal('l', [hyp('1', 'a', 'p')], 'inl'), goal('r', [hyp('2', 'b', 'q')], 'inr')])
  assert.deepEqual(trace([split], 't')[0].newFacts, [])
})

test('repeated runs of the same text are kept, one per goal', () => {
  const [g, l, r] = [goal('g'), goal('l', [], 'left'), goal('r', [], 'right')]
  const run = rec(0, 'assumption', 'assumption', [l], [])
  assert.deepEqual(shape([
    rec(null, '«tactic_<;>_»', 'constructor <;> assumption', [g], []),
    rec(0, 'constructor', 'constructor', [g], [l, r]),
    run,
    { ...run, before: [r] },
  ]), [[1, null, ''], [2, null, 'left'], [3, null, 'right']])
})

test('attempts that failed inside first and try are not steps', () => {
  const [g, k] = [goal('g'), goal('k')]
  assert.deepEqual(shape([
    rec(null, 'tacticTry_', 'try (have k := h; exact bad)', [g], [g]),
    rec(0, 'paren', '(have k := h; exact bad)', [g], [k]),
    rec(1, 'tacticHave__', 'have k := h', [g], [k]),
    rec(1, 'exact', 'exact bad', [k], [k]),
    rec(null, 'first', 'first | exact bad | exact h', [g], []),
    rec(4, 'tacticSeq', 'exact bad', [g], [g]),
    rec(5, 'exact', 'exact bad', [g], [g]),
    rec(4, 'tacticSeq', 'exact h', [g], []),
    rec(7, 'exact', 'exact h', [g], []),
  ]), [[0, null, ''], [8, null, '']])
})

test('match arms without a tag use their pattern', () => {
  const [g, z, s] = [goal('g'), goal('z'), goal('s')]
  assert.deepEqual(shape([
    rec(null, 'match', 'match n with | 0 => rfl | k+1 => simp', [g], []),
    rec(0, 'null', '| 0 =>', [z], [z]),
    rec(0, 'tacticRfl', 'rfl', [z], []),
    rec(0, 'null', '| k+1 =>', [s], [s]),
    rec(0, 'simp', 'simp', [s], []),
  ]), [[0, null, ''], [2, 0, '0'], [4, 0, 'k+1']])
})

test('unknown tactics are kept', () => {
  assert.deepEqual(shape([rec(null, 'myTactic', 'my_tactic', [goal('g')], [])]), [[0, null, '']])
})

test('missing theorems and broken tree links are rejected', () => {
  assert.throws(() => trace(rich(), 'nope'), /No tactic records/)
  for (const bad of [-1, 4, 5, 0.5, undefined, 999]) {
    const steps = rich()
    steps[4].parentIndex = bad as number
    assert.throws(() => trace(steps, 'inj_comp'), /invalid parentIndex/)
  }
})
