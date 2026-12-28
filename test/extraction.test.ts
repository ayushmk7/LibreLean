import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { extract } from '../src/audit.ts'
import { checkFile } from '../src/checks.ts'

const sample = 'proofs/samples/Sample.lean'

test('Lean accepts the samples without warnings', () => {
  for (const path of [sample, 'proofs/samples/demo.lean']) {
    execFileSync('lean', ['-DwarningAsError=true', path], { stdio: 'inherit' })
  }
})

test('two fresh extractions match the saved baseline byte for byte', () => {
  const baseline = readFileSync('proofs/samples/Sample.baseline.json')
  for (let run = 1; run <= 2; run++) {
    const actual = execFileSync('lean', ['--run', 'ProofExtract.lean', sample])
    assert.ok(actual.equals(baseline), `Extraction ${run} differs from Sample.baseline.json`)
  }
})

test('fresh rich extraction matches every sample step and statement check', () => {
  const { data } = extract(sample)
  assert.equal(data.diagnostics.length, 0)
  assert.ok(JSON.stringify(data) + '\n' === readFileSync('proofs/samples/Sample.audit.json', 'utf8'))
})

test('live checks distinguish suspicious statements, gaps, fallback and missing traces', () => {
  const file = 'test/fixtures/Safety.lean'
  const { data, source } = extract(file)
  const report = checkFile(data, source, file)
  assert.equal(report.hasErrors, false)
  const doc = (decl: string) => report.documents.find(t => t.decl === decl)!
  assert.deepEqual(doc('unusedHyp').unused, ['h'])
  assert.equal(doc('unusedHyp').contradiction, 'inconclusive')
  assert.equal(doc('impossibleHyp').contradiction, 'found')
  const traps = doc('numericTraps').warnings
  for (const text of ['natural-number subtraction', 'natural-number division', 'integer division']) {
    assert.ok(traps.some(t => t.includes(text)))
  }
  assert.deepEqual(traps.filter(t => t.includes('denominator')), ['denominator could be zero: n / d'])
  assert.ok(doc('extraAxiom').warnings.includes('Additional axiom: customAxiom'))
  assert.ok(doc('extraAxiom').steps[0].reasons.includes('customAxiom'))
  for (const decl of ['admittedGap', 'inheritedGap']) {
    assert.equal(doc(decl).status, 'admitted')
    assert.ok(doc(decl).axioms.includes('sorryAx'))
  }
  assert.ok(doc('admittedGap').directSorry)
  assert.equal(doc('admittedGap').steps[0].folded, false)
  assert.equal(doc('inheritedGap').directSorry, false)
  assert.deepEqual(doc('usesDefinition').definitions.map(d => d.name), ['quadruple', 'double'])
  assert.equal(doc('termOnly').status, 'untraced')
  assert.equal(doc('unknownTactic').steps[0].covered, false)
  assert.equal(doc('unknownTactic').steps[0].folded, false)
  assert.deepEqual(doc('nestedHave').steps.map(s => s.depth), [0, 1, 1, 0])
  const have = doc('foldedDependency').steps[1]
  assert.match(have.sentence, /h : p ∧ q \(folded\)/)
  assert.equal(have.dependencies[0].from, 0)
  assert.equal(doc('injOfComp').status, 'checked')
  assert.equal(doc('injOfComp').steps.filter(s => s.covered).length, 3)
})

test('a Lean error withholds the whole file, including an adjacent valid theorem', () => {
  const path = 'test/fixtures/Invalid.lean'
  const { data, source } = extract(path)
  const report = checkFile(data, source, path)
  assert.ok(report.hasErrors)
  assert.deepEqual(report.documents, [])
  assert.ok(report.diagnostics.some(d => d.line === 7 && d.severity === 'error'))
})
