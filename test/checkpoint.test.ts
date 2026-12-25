import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { plan } from '../src/plan.ts'
import { parseSteps } from '../src/schema.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const source = read('proofs/samples/Sample.lean')
const baseline = read('proofs/samples/Sample.baseline.json')
const raw = () => JSON.parse(baseline)
const parsed = () => parseSteps(raw(), source)
const bytes = Buffer.from(source, 'utf8')

test('CLI shows the four steps and exports the same plan as JSON', () => {
  const cli = (args: string[]) => execFileSync(process.execPath, ['src/cli.ts', ...args], { encoding: 'utf8' })
  const summary = cli([])
  assert.match(summary, /inj_comp · 11 records → 4 steps/)
  assert.match(summary, /intro x y h.*apply hf.*apply hg.*exact h.*No goals left/s)
  const json = cli(['proofs/samples/Sample.baseline.json', 'proofs/samples/Sample.lean', 'inj_comp'])
  assert.deepEqual(JSON.parse(json), plan(parsed(), 'inj_comp'))
})

test('parsing preserves every raw record and its UTF-8 source span', () => {
  const steps = parsed()
  assert.deepEqual(steps, raw())
  for (const s of steps) {
    assert.equal(bytes.subarray(s.startPos, s.endPos).toString('utf8'), s.src)
  }
})

test('inj_comp: 11 raw records become 4 steps linked to the originals', () => {
  const steps = parsed()
  assert.equal(steps.filter(s => s.decl === 'inj_comp').length, 11)

  const result = plan(steps, 'inj_comp')
  assert.equal(result.schemaVersion, 1)
  assert.equal(result.decl, 'inj_comp')
  assert.deepEqual(result.steps.map(s => s.src), ['intro x y h', 'apply hf', 'apply hg', 'exact h'])
  // Raw 5-7 are intro's own fragments; 0-3 are wrappers.
  assert.deepEqual(result.steps.map(s => s.rawIndex), [4, 8, 9, 10])
  for (const { rawIndex, ...step } of result.steps) {
    assert.deepEqual(step, raw()[rawIndex])
  }
})

test('rawIndex counts earlier declarations in the input', () => {
  const records = parsed()
  const steps = [...records.slice(11), ...records.slice(0, 11)]
  const result = plan(steps, 'inj_comp')
  assert.equal(result.steps[0].rawIndex, records.length - 11 + 4)
  for (const { rawIndex, ...step } of result.steps) {
    assert.deepEqual(step, steps[rawIndex])
  }
})

test('rejects incomplete, discontinuous and branching traces', () => {
  const steps = parsed()
  assert.throws(() => plan(steps.filter((_, i) => i !== 10), 'inj_comp'), /Open goals/)
  assert.throws(() => plan(steps.filter((_, i) => i !== 8), 'inj_comp'), /discontinuous/)
  assert.throws(() => plan(steps, 'len_app'), /Unsupported/)
  steps[8].before[0].target = 'False'
  assert.throws(() => plan(steps, 'inj_comp'), /discontinuous/)
})

test('inj_comp: goals chain from the statement to closure', () => {
  const { steps } = plan(parsed(), 'inj_comp')
  assert.deepEqual(steps.map(s => s.before.map(g => g.target)), [
    ['∀ (x y : A), g (f x) = g (f y) → x = y'],
    ['x = y'],
    ['f x = f y'],
    ['g (f x) = g (f y)'],
  ])
  assert.deepEqual(steps.map(s => s.after.map(g => g.target)), [
    ['x = y'],
    ['f x = f y'],
    ['g (f x) = g (f y)'],
    [],
  ])
  for (let i = 1; i < steps.length; i++) {
    assert.deepEqual(steps[i].before, steps[i - 1].after)
  }
})

test('inj_comp: intro adds x, y and h', () => {
  const [intro] = plan(parsed(), 'inj_comp').steps
  const old = new Set(intro.before[0].hyps.map(h => h.name))
  assert.deepEqual(intro.after[0].hyps.filter(h => !old.has(h.name)), [
    { name: 'x', type: 'A', isProp: false },
    { name: 'y', type: 'A', isProp: false },
    { name: 'h', type: 'g (f x) = g (f y)', isProp: true },
  ])
})

test('inj_comp: each step reports only its own evidence', () => {
  const { steps } = plan(parsed(), 'inj_comp')
  assert.deepEqual(steps.map(s => s.usesFacts), [[], ['hf'], ['hg'], ['h']])
  assert.deepEqual(steps.map(s => s.usesLemmas), [[], [], [], []])
})

test('exists_prime_gt: last exact uses h4 although its source never says so', () => {
  const last = parsed()
    .filter(s => s.decl === 'exists_prime_gt' && s.kind === 'Lean.Parser.Tactic.exact')
    .at(-1)
  assert.ok(last)
  assert.equal(last.src, 'exact absurd hp.1 (by omega)')
  assert.deepEqual([...last.usesFacts].sort(), ['h4', 'hp'])
  assert.deepEqual(last.after, [])
})

test('planning is repeatable and leaves its input alone', () => {
  const steps = parsed()
  const first = JSON.stringify(plan(steps, 'inj_comp'))
  assert.equal(JSON.stringify(plan(steps, 'inj_comp')), first)
  assert.equal(JSON.stringify(plan(parsed(), 'inj_comp')), first)
  assert.deepEqual(steps, raw())
})

test('unknown theorems are rejected', () => {
  assert.throws(() => plan(parsed(), 'no_such_theorem'))
  assert.throws(() => plan(parsed(), 'inj_com'))
})

test('malformed records are rejected', () => {
  for (const value of [null, undefined, {}, 'steps', 1, [null], [[]], [{}]]) {
    assert.throws(() => parseSteps(value, source), `accepted ${JSON.stringify(value)}`)
  }
  for (const field of Object.keys(raw()[4])) {
    const missing = raw()
    delete missing[4][field]
    assert.throws(() => parseSteps(missing, source), `accepted missing ${field}`)
    const wrong = raw()
    wrong[4][field] = null
    assert.throws(() => parseSteps(wrong, source), `accepted null ${field}`)
  }
  const badHyp = raw()
  badHyp[4].after[0].hyps[0].isProp = 'false'
  assert.throws(() => parseSteps(badHyp, source))
  const badGoal = raw()
  delete badGoal[4].before[0].target
  assert.throws(() => parseSteps(badGoal, source))
  const badFact = raw()
  badFact[8].usesFacts = [1]
  assert.throws(() => parseSteps(badFact, source))
})

test('invalid byte spans are rejected', () => {
  const split = bytes.indexOf('∀')
  const fragment = { ...raw()[4], startPos: split, endPos: split + 1, src: '�' }
  assert.throws(() => parseSteps([fragment], source))
  const { startPos, endPos } = raw()[4]
  const spans = [
    [-1, endPos],
    [startPos + 0.5, endPos],
    [endPos, startPos],
    [startPos + 1, endPos + 1],
    [startPos, bytes.length + 1],
  ]
  for (const [start, end] of spans) {
    const value = raw()
    Object.assign(value[4], { startPos: start, endPos: end })
    assert.throws(() => parseSteps(value, source), `accepted ${start}-${end}`)
  }
})

test('stale source is rejected', () => {
  assert.throws(() => parseSteps(raw(), `-- moved\n${source}`))
  const edited = source.replace('apply hf', 'apply hq')
  assert.notEqual(edited, source)
  assert.throws(() => parseSteps(raw(), edited))
  assert.throws(() => parseSteps(raw(), ''))
})
