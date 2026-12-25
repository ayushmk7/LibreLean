import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'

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
