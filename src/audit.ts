import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { digest, parseAudit } from './rich.ts'

// Only run on trusted files. Elaborating Lean can execute project code.
export function extract(path: string) {
  const source = readFileSync(path, 'utf8')
  const output = execFileSync('lean', ['--run', 'ProofExtract.lean', '--rich', path], {
    encoding: 'utf8', timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
  })
  if (readFileSync(path, 'utf8') !== source) throw new Error('Lean source changed during extraction')
  const data = parseAudit({ ...JSON.parse(output), schemaVersion: 2, sourceHash: digest(source) }, source)
  return { data, source }
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw new Error('Usage: node src/audit.ts FILE.lean')
  const { data } = extract(process.argv[2])
  console.log(JSON.stringify(data))
  if (data.diagnostics.some(d => d.severity === 'error')) process.exitCode = 1
}
