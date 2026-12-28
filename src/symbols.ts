import type { Expr } from './rich.ts'

// Lean head constant → [template, level]. {i:p} shows explicit argument i, in parentheses if its
// own level is below p. Membership.mem takes the collection first.
export const symbols = new Map<string, [template: string, level: number]>([
  ['Iff', ['{0:21} ↔ {1:21}', 20]],
  ['Or', ['{0:31} ∨ {1:30}', 30]],
  ['And', ['{0:36} ∧ {1:35}', 35]],
  ['Not', ['¬{0:100}', 40]],
  ['Eq', ['{0:51} = {1:51}', 50]],
  ['Ne', ['{0:51} ≠ {1:51}', 50]],
  ['LT.lt', ['{0:51} < {1:51}', 50]],
  ['LE.le', ['{0:51} ≤ {1:51}', 50]],
  ['GT.gt', ['{0:51} > {1:51}', 50]],
  ['GE.ge', ['{0:51} ≥ {1:51}', 50]],
  ['Dvd.dvd', ['{0:51} ∣ {1:51}', 50]],
  ['Membership.mem', ['{1:51} ∈ {0:51}', 50]],
  ['HasSubset.Subset', ['{0:51} ⊆ {1:51}', 50]],
  ['HasSSubset.SSubset', ['{0:51} ⊂ {1:51}', 50]],
  ['HAdd.hAdd', ['{0:65} + {1:66}', 65]],
  ['HSub.hSub', ['{0:65} - {1:66}', 65]],
  ['HAppend.hAppend', ['{0:65} ++ {1:66}', 65]],
  ['Neg.neg', ['-{0:100}', 65]],
  ['List.cons', ['{0:68} :: {1:67}', 67]],
  ['HMul.hMul', ['{0:70} * {1:71}', 70]],
  ['HDiv.hDiv', ['{0:70} / {1:71}', 70]],
  ['HMod.hMod', ['{0:70} % {1:71}', 70]],
  ['Union.union', ['{0:71} ∪ {1:71}', 70]],
  ['Inter.inter', ['{0:71} ∩ {1:71}', 70]],
  ['SDiff.sdiff', ['{0:71} \\ {1:71}', 70]],
  ['HPow.hPow', ['{0:76} ^ {1:76}', 75]],
  ['Function.comp', ['{0:91} ∘ {1:91}', 90]],
  ['Singleton.singleton', ['{{0:0}}', 100]],
  ['EmptyCollection.emptyCollection', ['∅', 100]],
  ['List.nil', ['[]', 100]],
])

const name = String.raw`[\p{L}_][\p{L}\p{N}_'!?]*`
const atom = new RegExp(String.raw`^(?:${name}(?:\.${name})*|\d+)$`, 'u')
const simpleName = new RegExp(`^${name}$`, 'u')

function unsupported(): never {
  throw new Error('Unsupported expression')
}

/** The items of a list written out in full, or null when its tail is something else. */
function items({ head, args }: Expr): Expr[] | null {
  if (head === 'List.nil') return []
  const rest = head === 'List.cons' && args?.length === 2 ? items(args[1]) : null
  return rest && [args![0], ...rest]
}

function render(e: Expr, min = 0): string {
  const { text, head, args } = e
  if (!args?.length && atom.test(text)) return text
  if (head === undefined || !args) return unsupported()
  // Lean printed a plain application, so the head is a named function, even one called "Not".
  if (simpleName.test(head) && text.startsWith(head) && /\s/.test(text[head.length] ?? '')) {
    return `${head}(${args.map(a => render(a)).join(', ')})`
  }
  const list = items(e)
  if (list?.length) return `[${list.map(a => render(a)).join(', ')}]`
  const [template, level] = symbols.get(head) ?? unsupported()
  const shown = template.replace(/\{(\d+):(\d+)\}/g, (_, i, p) => render(args[i] ?? unsupported(), +p))
  return level < min ? `(${shown})` : shown
}

// Check 3. What each notation means, written separately from `symbols` on purpose: deriving either
// table from the other would let one wrong entry pass its own check.
type Infix = { head: string; level: number; left: number; right: number; swap?: true }
const infix = (head: string, level: number, left = level + 1, right = level + 1): Infix =>
  ({ head, level, left, right })
const meanings = new Map<string, Infix>([
  ['↔', infix('Iff', 20)],
  ['∨', infix('Or', 30, 31, 30)],
  ['∧', infix('And', 35, 36, 35)],
  ['=', infix('Eq', 50)],
  ['≠', infix('Ne', 50)],
  ['<', infix('LT.lt', 50)],
  ['≤', infix('LE.le', 50)],
  ['>', infix('GT.gt', 50)],
  ['≥', infix('GE.ge', 50)],
  ['∣', infix('Dvd.dvd', 50)],
  ['∈', { ...infix('Membership.mem', 50), swap: true }],
  ['⊆', infix('HasSubset.Subset', 50)],
  ['⊂', infix('HasSSubset.SSubset', 50)],
  ['+', infix('HAdd.hAdd', 65, 65)],
  ['-', infix('HSub.hSub', 65, 65)],
  ['++', infix('HAppend.hAppend', 65, 65)],
  ['::', infix('List.cons', 67, 68, 67)],
  ['*', infix('HMul.hMul', 70, 70)],
  ['/', infix('HDiv.hDiv', 70, 70)],
  ['%', infix('HMod.hMod', 70, 70)],
  ['∪', infix('Union.union', 70)],
  ['∩', infix('Inter.inter', 70)],
  ['\\', infix('SDiff.sdiff', 70)],
  ['^', infix('HPow.hPow', 75)],
  ['∘', infix('Function.comp', 90)],
])
const prefixes = new Map([['¬', { head: 'Not', level: 40 }], ['-', { head: 'Neg.neg', level: 65 }]])

type Tree = { head: string; args: Tree[] } // an atom has no args
const tokens = new RegExp(String.raw`${name}(?:\.${name})*|\d+|\+\+|::|[^\s]`, 'gu')

/** Reads a formula back. Throws unless it has exactly one reading under `meanings`. */
function parse(shown: string): Tree {
  const queue = shown.match(tokens) ?? []
  let at = 0
  const expect = (token: string) => { if (queue[at++] !== token) unsupported() }

  /** Comma-separated expressions up to `close`. */
  function sequence(close: string): Tree[] {
    const found: Tree[] = []
    do found.push(expression(0)); while (queue[at] === ',' && at++)
    expect(close)
    return found
  }

  function operand(): [Tree, level: number] {
    const token = queue[at++] ?? unsupported()
    const prefix = prefixes.get(token)
    if (prefix) {
      const [arg, level] = operand()
      return level < 100 ? unsupported() : [{ head: prefix.head, args: [arg] }, prefix.level]
    }
    if (token === '(') {
      const inner = expression(0)
      expect(')')
      return [inner, 100]
    }
    if (token === '{') {
      const inner = expression(0)
      expect('}')
      return [{ head: 'Singleton.singleton', args: [inner] }, 100]
    }
    if (token === '∅') return [{ head: 'EmptyCollection.emptyCollection', args: [] }, 100]
    if (token === '[') {
      const list = queue[at] === ']' ? (at++, []) : sequence(']')
      return [list.reduceRight<Tree>((tail, a) => ({ head: 'List.cons', args: [a, tail] }), { head: 'List.nil', args: [] }), 100]
    }
    if (!atom.test(token)) return unsupported()
    return [{ head: token, args: queue[at] === '(' ? (at++, sequence(')')) : [] }, 100]
  }

  function expression(min: number): Tree {
    let [left, level] = operand()
    if (level < min) unsupported()
    for (let op; (op = meanings.get(queue[at])) && op.level >= min; level = op.level) {
      if (level < op.left) unsupported()
      at++
      const right = expression(op.right)
      left = { head: op.head, args: op.swap ? [right, left] : [left, right] }
    }
    return left
  }

  const tree = expression(0)
  return at === queue.length ? tree : unsupported()
}

function same(e: Expr, tree: Tree): boolean {
  const args = e.args ?? []
  const head = !args.length && atom.test(e.text) ? e.text : e.head
  return head === tree.head && args.length === tree.args.length && args.every((a, i) => same(a, tree.args[i]))
}

/** Shows an expression as maths, or as Lean's exact text when that can't be done and read back safely. */
export function formula(expr: Expr): string {
  try {
    const shown = render(expr)
    return same(expr, parse(shown)) ? shown : expr.text
  } catch {
    // Fail closed: anything unsupported, malformed or too deep keeps Lean's own text.
    return expr.text
  }
}
