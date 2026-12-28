import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { checkEvidence, checkFile, tracedFormula } from '../src/checks.ts'
import { parseAudit, type Audit } from '../src/rich.ts'

const source = readFileSync('proofs/samples/Sample.lean', 'utf8')
const audit = () => parseAudit(JSON.parse(readFileSync('proofs/samples/Sample.audit.json', 'utf8')), source)
const documents = checkFile(audit(), source, 'Sample.lean').documents

test('the final prime argument links both facts, including the hidden bound', () => {
  const { steps, lines } = documents.find(t => t.decl === 'exists_prime_gt')!
  assert.equal(lines[0].number, 45)
  const last = steps.find(s => s.rawIndex === 129)!
  assert.deepEqual(last.reasons, ['hp', 'h4'])
  assert.doesNotMatch(last.src, /h4/)
  assert.deepEqual(last.dependencies.map(d => [d.name, steps[d.from].rawIndex]), [['hp', 111], ['h4', 123]])
  assert.equal(steps.at(-1)?.parent, 129)
  assert.equal(lines.at(-1)?.stepIndex, steps.indexOf(last))
})

test('both induction arms are visible and clickable inside their parent span', () => {
  const doc = documents.find(t => t.decl === 'len_app')!
  assert.equal(doc.status, 'checked')
  for (const branch of ['nil', 'cons']) {
    const i = doc.steps.findIndex(s => s.branch === branch)
    assert.ok(doc.lines.some(l => l.stepIndex === i))
    assert.equal(doc.steps[i].folded, false)
  }
})

test('invented reasons and foreign evidence fall back, foreign expressions abort', () => {
  const step = documents[0].steps[1]
  assert.equal(checkEvidence(step, step).covered, true)
  assert.equal(checkEvidence(step, { ...step, reasons: ['hg'] }).covered, false)
  assert.equal(checkEvidence(step, { ...step, evidence: [structuredClone(step.evidence[0])] }).covered, false)
  const unused = step.before[0].hyps.find(h => h.name === 'hg')!
  assert.equal(checkEvidence(step, { ...step, evidence: [unused] }).covered, false)
  const expr = step.after[0].targetExpr
  assert.equal(tracedFormula(step, expr), 'f(x) = f(y)')
  assert.throws(() => tracedFormula(step, { ...expr }), /Untraceable/)
})

test('a stale source, broken provenance or malformed audit cannot get a verdict', () => {
  assert.throws(() => parseAudit(audit(), source + ' '), /fingerprint/)
  for (const mutate of [
    (a: Audit) => { a.steps[0].parentIndex = 1 },
    (a: Audit) => { a.steps[8].usesFactIds = [] },
    (a: Audit) => { a.steps[8].usesFactIds[0] = 'wrong' },
    (a: Audit) => { a.theorems[0].range = [0, Buffer.byteLength(source.split('→')[0]) + 1] },
    (a: Audit) => { a.steps[0].before[0].targetExpr.text = 'False' },
    (a: Audit) => { a.theorems[0].range = [0, 999999] },
    (a: Audit) => { a.diagnostics.push({ severity: 'typo', message: '', line: 0, column: 0 }) },
  ]) {
    const a = audit()
    mutate(a)
    assert.throws(() => parseAudit(a, source))
  }
})

test('a recovered subproof alone does not get a complete trace verdict', () => {
  const a = audit()
  const onlyWrapper = { ...a, steps: a.steps.slice(0, 1), theorems: a.theorems.slice(0, 1) }
  assert.equal(checkFile(onlyWrapper, source, 'sample').documents[0].status, 'partial')
  a.steps[0].endPos--
  assert.equal(checkFile(a, source, 'sample').documents[0].status, 'partial')
})
