import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { explain } from './explain.ts'
import { plan } from './plan.ts'
import { parseSteps } from './schema.ts'
import { sourceLines } from './source.ts'

const read = (path: string) => readFileSync(path, 'utf8')
const source = read('proofs/samples/Sample.lean')
const baseline = read('proofs/samples/Sample.baseline.json')

// The checked-sample label belongs only to this previously compiled source and trace.
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
if (digest(source) !== 'f5ff3c00e539817544ea1b223588fe67096b18a9481c5abab53604be03391559' ||
    digest(baseline) !== 'e9d73d3dbcf00da6e4b05e4aacddaab0d4c6a346bc8d7c4236c19ad18082b805') {
  throw new Error('Sample or baseline changed. Recheck with Lean and review the reader before updating the fingerprints.')
}

const { steps } = plan(parseSteps(JSON.parse(baseline), source), 'inj_comp')
const data = {
  lines: sourceLines(source, steps),
  steps: steps.map(step => ({ ...step, ...explain(step) })),
}
const html = read('reader/index.html')
  .replace('/* CSS */', () => read('reader/style.css'))
  .replace('/* JS */', () => read('reader/reader.js'))
  .replace('<!-- DATA -->', () => JSON.stringify(data).replaceAll('<', '\\u003c'))

mkdirSync('dist', { recursive: true })
writeFileSync('dist/reader.html', html)
console.log('Open ' + resolve('dist/reader.html'))
