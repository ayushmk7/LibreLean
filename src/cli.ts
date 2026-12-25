import { readFileSync } from 'node:fs'
import { plan } from './plan.ts'
import { parseSteps } from './schema.ts'

const args = process.argv.slice(2)
const [stepsPath = 'proofs/samples/Sample.baseline.json',
       sourcePath = 'proofs/samples/Sample.lean', decl = 'inj_comp'] = args

try {
  if (args.length !== 0 && args.length !== 3) {
    throw new Error('Usage: node src/cli.ts [steps.json source.lean theorem]')
  }
  const source = readFileSync(sourcePath, 'utf8')
  const records = parseSteps(JSON.parse(readFileSync(stepsPath, 'utf8')), source)
  const result = plan(records, decl)
  if (args.length) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`${decl} · ${records.filter(s => s.decl === decl).length} records → ${result.steps.length} steps`)
    console.table(result.steps.map(s => ({
      tactic: s.src, before: s.before[0].target, facts: s.usesFacts.join(', '),
      after: s.after[0]?.target ?? 'No goals left',
    })))
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
