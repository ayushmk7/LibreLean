import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { extract } from './audit.ts'
import { checkFile } from './checks.ts'
import { digest, parseAudit } from './rich.ts'

const read = (path: string) => readFileSync(path, 'utf8')

function sample() {
  const source = read('proofs/samples/Sample.lean')
  const audit = read('proofs/samples/Sample.audit.json')
  if (digest(audit) !== '8bae19039f5496cbe037ca1496bfe5de74fdf126d6e107d3b9a9ea6d5584f417') {
    throw new Error('Sample audit changed. Recheck with Lean before updating the fingerprint.')
  }
  const data = parseAudit(JSON.parse(audit), source)
  // These readings belong only to the pinned definitions, never to a name in a user file.
  const readings: Record<string, string> = {
    IsPrime: 'The number is at least two and each of its natural divisors is one or the number itself.',
    fact: 'The factorial starts at one for zero. Each next value multiplies the previous one by the next number.',
    len: 'The empty list has length zero. Adding one element increases the length by one.',
    app: 'Append the second list to the end of the first, preserving the order of the elements.',
  }
  for (const t of data.theorems) for (const d of t.definitions) d.description = readings[d.name] ?? d.description
  return { source, data }
}

if (process.argv.length > 3) throw new Error('Usage: npm run reader -- [FILE.lean]')
const path = process.argv[2]
const { data, source } = path ? extract(path) : sample()
const report = checkFile(data, source, path ? basename(path) : 'Sample.lean')
const html = read('reader/index.html')
  .replace('/* CSS */', () => read('reader/style.css'))
  .replace('/* JS */', () => read('reader/reader.js'))
  .replace('<!-- DATA -->', () => JSON.stringify(report).replaceAll('<', '\\u003c'))

mkdirSync('dist', { recursive: true })
const output = path ? 'dist/analysis.html' : 'dist/reader.html'
writeFileSync(output, html)
console.log('Open ' + resolve(output))
if (report.hasErrors) process.exitCode = 1
