import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { RichGoal } from '../src/rich.ts'
import { sourceLines } from '../src/source.ts'
import { plan } from '../src/plan.ts'
import { parseSteps } from '../src/schema.ts'

const source = readFileSync('proofs/samples/Sample.lean', 'utf8')
const raw = JSON.parse(readFileSync('proofs/samples/Sample.baseline.json', 'utf8'))
const { steps } = plan(parseSteps(raw, source), 'inj_comp')

test('source buttons follow the recorded byte ranges after Unicode text', () => {
  const lines = sourceLines(source, steps)
  assert.deepEqual(lines.map(l => l.stepIndex), [null, null, null, null, 0, 1, 2, 3])
  assert.equal(lines.map(l => l.text).join('\n'), source.split('\n\n')[0])
  for (const [i, step] of steps.entries()) {
    assert.equal(lines[i + 4].text.trim(), step.src)
    assert.equal(lines[i + 4].number, i + 5)
  }
})

test('offline reader embeds the four original states and explanations deterministically', () => {
  function build() {
    execFileSync(process.execPath, ['src/reader.ts'])
    return readFileSync('dist/reader.html', 'utf8')
  }
  const html = build()
  assert.ok(html === build(), 'reader builds differ')
  assert.doesNotMatch(html, /<(?:script|link|img)\s[^>]*(?:src|href)=/i)
  const payload = html.match(/<script type="application\/json" id="data">([^<]+)<\/script>/)
  assert.ok(payload)
  const report = JSON.parse(payload[1])
  assert.equal(report.hasErrors, false)
  assert.equal(report.documents.length, 6)
  const data = report.documents[0]
  assert.deepEqual(data.lines, sourceLines(source, steps))
  assert.equal(data.steps.length, steps.length)
  for (const [index, actual] of data.steps.entries()) {
    const { title, sentence, evidence, covered } = actual
    const plain = (g: RichGoal) => ({ id: g.id, tag: g.tag, target: g.target,
      hyps: g.hyps.map(({ name, type, isProp }) => ({ name, type, isProp })) })
    const record = Object.fromEntries(Object.keys(steps[index]).map(key => [key, actual[key]]))
    assert.deepEqual({ ...record, before: actual.before.map(plain), after: actual.after.map(plain) }, steps[index])
    assert.ok(title && sentence && evidence.length && covered)
  }
})
