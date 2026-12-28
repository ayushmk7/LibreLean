// Raw extractor output (Appendix B of docs/lean-proof-reader.md). See docs/schema.md.

export type Hyp = { name: string; type: string; isProp: boolean }
export type Goal = { id: string; tag: string; hyps: Hyp[]; target: string }
export type Step = {
  decl: string
  kind: string
  src: string
  startPos: number // UTF-8 byte offset, inclusive
  endPos: number // UTF-8 byte offset, exclusive
  before: Goal[]
  after: Goal[]
  usesLemmas: string[]
  usesFacts: string[]
}

export type Check = (value: unknown, path: string) => void

function fail(path: string, message: string): never {
  throw new Error(`${path}: ${message}`)
}

function describe(value: unknown): string {
  return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
}

export const string: Check = (v, path) => {
  if (typeof v !== 'string') fail(path, `expected string, got ${describe(v)}`)
}
export const boolean: Check = (v, path) => {
  if (typeof v !== 'boolean') fail(path, `expected boolean, got ${describe(v)}`)
}
export const offset: Check = (v, path) => {
  if (!Number.isSafeInteger(v) || (v as number) < 0) {
    fail(path, `expected non-negative integer, got ${typeof v === 'number' ? v : describe(v)}`)
  }
}
export const arrayOf = (item: Check): Check => (v, path) => {
  if (!Array.isArray(v)) fail(path, `expected array, got ${describe(v)}`)
  // Indexed loop: forEach would skip holes in sparse arrays.
  for (let i = 0; i < v.length; i++) item(v[i], `${path}[${i}]`)
}
export const object = (fields: Record<string, Check>): Check => (v, path) => {
  if (describe(v) !== 'object') fail(path, `expected object, got ${describe(v)}`)
  const record = v as Record<string, unknown>
  for (const key of Object.keys(fields)) {
    if (!Object.hasOwn(record, key)) fail(`${path}.${key}`, 'missing field')
    fields[key](record[key], `${path}.${key}`)
  }
  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(fields, key)) fail(`${path}.${key}`, 'unknown field')
  }
}

export const goalFields = {
  id: string,
  tag: string,
  hyps: arrayOf(object({ name: string, type: string, isProp: boolean })),
  target: string,
}
const goal = object(goalFields)
export const stepFields = {
  decl: string,
  kind: string,
  src: string,
  startPos: offset,
  endPos: offset,
  before: arrayOf(goal),
  after: arrayOf(goal),
  usesLemmas: arrayOf(string),
  usesFacts: arrayOf(string),
}
const step = object(stepFields)

/**
 * Validates a raw extractor array against the exact source it came from.
 * Throws an Error naming the offending path; returns the input unchanged.
 */
export function parseSteps(value: unknown, source: string): Step[] {
  arrayOf(step)(value, 'steps')
  const steps = value as Step[]
  checkSpans(steps, source)
  return steps
}

export function checkSpans(steps: Step[], source: string) {
  const bytes = new TextEncoder().encode(source)
  // fatal: a span that cuts a character is an error. ignoreBOM: keep a leading BOM in the text.
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

  steps.forEach(({ startPos, endPos, src }, i) => {
    const path = `steps[${i}]`
    if (endPos < startPos) fail(path, `endPos ${endPos} is before startPos ${startPos}`)
    if (endPos > bytes.length) fail(path, `endPos ${endPos} is past the end of the source (${bytes.length} bytes)`)
    let text: string
    try {
      text = decoder.decode(bytes.subarray(startPos, endPos))
    } catch {
      fail(path, `span ${startPos}..${endPos} splits a UTF-8 character`)
    }
    if (text !== src) {
      fail(path, `src does not match source bytes ${startPos}..${endPos}: expected ${JSON.stringify(text)}, got ${JSON.stringify(src)}`)
    }
  })
}
