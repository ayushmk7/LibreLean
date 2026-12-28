import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Expr, RichGoal, RichHyp, TraceStep } from '../src/rich.ts'
import type { Step } from '../src/schema.ts'
import { describe, glossary, templates } from '../src/templates.ts'

const raw: Step[] = JSON.parse(readFileSync(new URL('../proofs/samples/Sample.baseline.json', import.meta.url), 'utf8'))

// The baseline has no expression trees or fact IDs, so derive stand-ins from its text.
function rich(step: Step): TraceStep {
  const goal = (g: Step['before'][number]): RichGoal => ({
    ...g, targetExpr: { text: g.target },
    hyps: g.hyps.map(h => ({ ...h, id: `${h.name}:${h.type}`, typeExpr: { text: h.type } })),
  })
  const before = step.before.map(goal)
  return {
    ...step, before, after: step.after.map(goal), parentIndex: null, rawIndex: 0, parent: null, depth: 0, branch: '', newFacts: [],
    usesFactIds: step.usesFacts.map(n => before.flatMap(g => g.hyps).findLast(h => h.name === n)!.id),
  }
}
const real = (decl: string, start: string) => rich(raw.find(s =>
  s.decl === decl && s.src.startsWith(start) && !/Seq|byTactic|^by$|^null$/.test(s.kind.replace('rwSeq', 'rw')))!)

const P = (name: string, type: string): RichHyp => ({ id: `${name}:${type}`, name, type, isProp: true, typeExpr: { text: type } })
const O = (name: string, type: string): RichHyp => ({ ...P(name, type), isProp: false })
const G = (id: string, target: string, ...hyps: RichHyp[]): RichGoal =>
  ({ id, tag: '[anonymous]', target, targetExpr: { text: target }, hyps })
const make = (kind: string, src: string, before: RichGoal[], after: RichGoal[], facts: RichHyp[] = [], usesLemmas: string[] = []): TraceStep => ({
  decl: 'd', kind: `Lean.Parser.Tactic.${kind}`, src, startPos: 0, endPos: Buffer.byteLength(src), before, after, usesLemmas,
  usesFacts: facts.map(h => h.name), usesFactIds: facts.map(h => h.id),
  parentIndex: null, rawIndex: 0, parent: null, depth: 0, branch: '', newFacts: [],
})
const tex = (e: Expr) => `$${e.text}$`
const say = (s: TraceStep) => describe(s, tex).sentence

test('real sample steps read in the direction Lean took', () => {
  const cases: [decl: string, src: string, sentence: string][] = [
    ['exists_prime_gt', 'have h2', 'By monotonicity of the successor and `fact_pos`, we have $2 ≤ fact n + 1$.'],
    ['exists_prime_gt', 'obtain', 'By h2 and `exists_prime_factor`, there is p such that $IsPrime p$ and $p ∣ fact n + 1$.'],
    ['exists_prime_gt', 'refine', 'We claim p works; by hp, it remains to show $n < p$.'],
    ['exists_prime_gt', 'apply', 'By the ordering of the naturals, it suffices to show $¬p ≤ n$.'],
    ['exists_prime_gt', 'intro', 'Suppose, for contradiction, that $p ≤ n$.'],
    ['exists_prime_gt', 'exact', 'By hp and h4, we reach a contradiction.'],
    ['dvd_fact', 'by_cases', 'We consider 2 cases: $p = n + 1$; or $¬p = n + 1$.'],
    ['len_app', 'induction', 'We prove $len (app xs ys) = len xs + len ys$ by induction on xs.'],
    ['len_app', 'simp', 'Simplifying, we must show $len ys = 0 + len ys$.'],
    ['len_app', 'rw', 'Rewriting with ih, we must show $len xs + len ys + 1 = len xs + 1 + len ys$.'],
    ['len_app', 'omega', 'By arithmetic, we conclude $len ys = 0 + len ys$.'],
  ]
  for (const [decl, src, sentence] of cases) assert.equal(say(real(decl, src)), sentence)
  assert.equal(describe(real('inj_comp', 'apply hf'), tex).sentence, 'Since f is injective, it suffices to show that f(x) = f(y).')
})

test('every real tactic is covered, deterministic and backed by its own record', () => {
  const steps = raw.filter(s => !/Seq1?|byTactic|^by$|^null$|^ident$|cdot|^«[;\]]/.test(s.kind.replace('rwSeq', 'rw'))).map(rich)
  assert.equal(steps.length, 49)
  for (const step of steps) {
    const goals = [...step.before, ...step.after]
    const own = new Set<Expr>(goals.flatMap(g => [g.targetExpr, ...g.hyps.map(h => h.typeExpr)]))
    const hyps = new Set(goals.flatMap(g => g.hyps))
    const before = structuredClone(step)
    const d = describe(step, e => { assert(own.has(e), `${step.src}: foreign formula`); return tex(e) })
    assert(d.covered, step.src)
    assert(d.evidence.every(h => hyps.has(h)))
    assert(d.reasons.every(r => step.usesFacts.includes(r) || step.usesLemmas.includes(r)))
    if (!step.kind.endsWith('induction')) assert(step.usesFacts.every(f => d.reasons.includes(f)), step.src)
    assert.deepEqual(describe(step, tex), describe(step, tex))
    assert.deepEqual(step, before)
  }
})

test('rewriting a hypothesis is not worded as changing the goal', () => {
  const [e, h, h2] = [P('e', 'a = b'), P('h', 'a < c'), P('h', 'b < c')]
  const s = make('rwSeq', 'rw [e] at h', [G('1', 'T', e, h)], [G('2', 'T', e, h2)], [e, h], ['congrArg'])
  assert.equal(say(s), 'Rewriting h with e, we have $b < c$.')
  assert.deepEqual(describe(s, tex).reasons, ['e', 'h'])
})

test('simp may close a goal, and steps may have no visible reason', () => {
  assert.equal(say(make('simp', 'simp', [G('1', 'a = a')], [], [], ['of_eq_true', 'eq_self'])), 'Simplifying, we conclude $a = a$.')
  assert.equal(say(make('exact', 'exact foo', [G('1', 'P')], [])), 'We conclude $P$.')
})

test('intro separates objects, assumptions and a supposition for contradiction', () => {
  const [x, p, q] = [O('x', 'Nat'), P('hp', 'P x'), P('hq', 'Q x')]
  assert.equal(say(make('intro', 'intro x hp', [G('1', 'S')], [G('2', 'R x', x, p)])),
    'Let x be arbitrary. Assume $P x$. We must show $R x$.')
  assert.equal(say(make('intro', 'intro x hp hq', [G('1', 'S')], [G('2', 'False', x, p, q)])),
    'Let x be arbitrary. Assume $P x$. Suppose, for contradiction, that $Q x$.')
})

test('goal-directed tactics state what remains', () => {
  const [a, b] = [G('2', 'A'), G('3', 'B')]
  const h = P('h', 'A → B → C')
  assert.equal(say(make('constructor', 'constructor', [G('1', 'A ∧ B')], [a, b])), 'We prove $A$ and $B$ separately.')
  assert.equal(say(make('apply', 'apply h', [G('1', 'C', h), G('9', 'Z')], [G('2', 'A', h), G('3', 'B', h), G('9', 'Z')], [h])),
    'By h, it suffices to show $A$ and $B$.')
  assert.equal(say(make('tacticExfalso', 'exfalso', [a], [G('5', 'False')])), 'It suffices to reach a contradiction.')
  assert.equal(say(make('refine', 'refine ⟨2, ?_⟩', [G('1', '∃ n, n < 3')], [G('2', '2 < 3')])),
    'We claim the witness given in the Lean step works; it remains to show $2 < 3$.')
})

test('cases, calc and gaps', () => {
  const [h, p, q] = [P('h', 'P ∨ Q'), P('a', 'P'), P('b', 'Q')]
  assert.equal(say(make('rcases', 'rcases h with a | b', [G('1', 'T', h)], [G('2', 'T', p), G('3', 'T', q)], [h])),
    'By h, we consider 2 cases: $P$; or $Q$.')
  assert.equal(say(make('cases', 'cases h with\n | inl a => exact x', [G('1', 'T', h)], [], [h])), 'We argue by cases on $P ∨ Q$.')
  assert.equal(say({ ...make('', 'calc a = c := h', [G('1', 'a = c', h)], [], [h]), kind: 'Lean.calcTactic' }),
    'By a chain of relations using h, we conclude $a = c$.')
  assert.equal(say(make('tacticSorry', 'sorry', [G('1', 'P')], [])), 'Gap: the Lean proof leaves $P$ unproved.')
  assert.equal(say(make('tacticHave__', 'have a : P := by sorry', [G('1', 'T')], [G('2', 'T', p)])),
    'Gap: $P$ is stated, but part of its proof is missing.')
})

test('uncertain steps get the marked fallback', () => {
  const h = P('h', 'P')
  const cases: [TraceStep, string][] = [
    [make('foo', 'foo', [G('1', 'P')], [G('2', 'Q')]), 'The Lean step `foo` reduces $P$ to $Q$.'],
    [make('foo', 'foo', [G('1', 'P')], []), 'The Lean step `foo` closes the goal $P$.'],
    [make('foo', 'foo', [G('1', 'T')], [G('2', 'T', h)]), 'The Lean step `foo` adds $P$.'],
    // An undecided value is not something to prove.
    [make('apply', 'apply t', [G('1', 'a < c')], [G('2', 'a < ?m'), G('3', 'Nat')]), 'The Lean step `apply` reduces $a < c$ to $a < ?m$ and $Nat$.'],
    // The keyword must agree with the syntax kind.
    [make('«tactic_<;>_»', 'simp <;> omega', [G('1', 'P')], []), 'The Lean step `simp` closes the goal $P$.'],
    [make('omega', 'omega', [G('1', 'P'), G('2', 'Q')], []), 'This Lean step changes the proof state in a way no template covers.'],
  ]
  for (const [step, sentence] of cases) {
    const d = describe(step, tex)
    assert.equal(d.sentence, sentence)
    assert.equal(d.covered, false)
  }
  for (const change of [{ usesFactIds: ['missing'] }, { usesFacts: ['other'] }, { usesFactIds: [] }]) {
    const d = describe({ ...make('exact', 'exact h', [G('1', 'P', h)], [], [h]), ...change }, tex)
    assert.deepEqual([d.covered, d.evidence, d.reasons], [false, [], []])
  }
  assert.equal(describe({ ...real('inj_comp', 'exact h'), usesFactIds: ['missing'] }, tex).covered, false)
})

test('a shadowed fact is cited by its statement', () => {
  const [old, h] = [P('h', 'P'), P('h', 'Q')]
  assert.equal(say(make('exact', 'exact h', [G('1', 'Q', old, h)], [], [h])), 'By $Q$, we conclude $Q$.')
})

test('glossary labels stay out of the evidence, and reviews start blank', () => {
  const d = describe(make('exact', 'exact x', [G('1', 'a ∣ c')], [], [], ['Nat.dvd_trans', 'Iff.mp', 'foo._proof_1']), tex)
  assert.equal(d.sentence, `By ${glossary['Nat.dvd_trans']}, we conclude $a ∣ c$.`)
  assert.deepEqual(d.reasons, ['Nat.dvd_trans'])
  for (const t of Object.values(templates)) assert.deepEqual(t.review, { by: null, at: null })
})
