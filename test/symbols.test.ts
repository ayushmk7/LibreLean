import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Expr } from '../src/rich.ts'
import { formula, symbols } from '../src/symbols.ts'

const v = (text: string): Expr => ({ text })
const app = (text: string, head: string, ...args: Expr[]): Expr => ({ text, head, args })
const [a, b, c, n, p, xs] = ['a', 'b', 'c', 'n', 'p', 'xs'].map(v)
const nil = app('[]', 'List.nil')
const factN = app('fact n', 'fact', n)
const succ = app('fact n + 1', 'HAdd.hAdd', factN, v('1'))
const divides = app('p ∣ fact n + 1', 'Dvd.dvd', p, succ)

/** Runs `check` with one display entry replaced, then restores it. */
function withSymbol(head: string, template: string, check: () => void, level?: number) {
  const original = symbols.get(head)!
  symbols.set(head, [template, level ?? original[1]])
  try { check() } finally { symbols.set(head, original) }
}

test('sample expressions read as maths', () => {
  const [x, y] = [v('x'), v('y')]
  const gf = (z: Expr) => app(`g (f ${z.text})`, 'g', app(`f ${z.text}`, 'f', z))
  assert.equal(formula(app('g (f x) = g (f y)', 'Eq', gf(x), gf(y))), 'g(f(x)) = g(f(y))')
  assert.equal(formula(divides), 'p ∣ fact(n) + 1')
  assert.equal(formula(app('¬p ≤ n', 'Not', app('p ≤ n', 'LE.le', p, n))), '¬(p ≤ n)')
  const cons = app('a :: xs', 'List.cons', a, xs)
  assert.equal(formula(app('len (app (a :: xs) b)', 'len', app('app (a :: xs) b', 'app', cons, b))),
    'len(app(a :: xs, b))')
})

test('nested expressions keep their grouping', () => {
  const sub = (x: Expr, y: Expr) => app('?', 'HSub.hSub', x, y)
  assert.equal(formula(sub(sub(a, b), c)), 'a - b - c')
  assert.equal(formula(sub(a, sub(b, c))), 'a - (b - c)')
  const and = (x: Expr, y: Expr) => app('?', 'And', x, y)
  const or = (x: Expr, y: Expr) => app('?', 'Or', x, y)
  assert.equal(formula(and(a, or(b, c))), 'a ∧ (b ∨ c)')
  assert.equal(formula(and(and(a, b), c)), '(a ∧ b) ∧ c')
  const neg = app('-a', 'Neg.neg', a)
  assert.equal(formula(app('(-a) ^ 2', 'HPow.hPow', neg, v('2'))), '(-a) ^ 2')
})

test('sets and lists', () => {
  assert.equal(formula(app('a ∈ xs', 'Membership.mem', xs, a)), 'a ∈ xs') // Lean puts the collection first
  const list = app('[a, b]', 'List.cons', a, app('[b]', 'List.cons', b, nil))
  assert.equal(formula(list), '[a, b]')
  assert.equal(formula(app('xs ++ []', 'HAppend.hAppend', xs, nil)), 'xs ++ []')
  assert.equal(formula(app('{a} ∪ b', 'Union.union', app('{a}', 'Singleton.singleton', a), b)), '{a} ∪ b')
})

test('every display entry agrees with its independent meaning', () => {
  for (const [head, [template]] of symbols) {
    const arity = new Set(template.match(/\d+(?=:)/g)).size
    const shown = formula(app('LEAN TEXT', head, ...[a, b].slice(0, arity)))
    assert.notEqual(shown, 'LEAN TEXT', head)
  }
})

test('a wrong symbol falls back to Lean text, also when nested', () => {
  const nested = app('p ∣ fact n + 1 ∧ a', 'And', divides, a)
  for (const wrong of ['{0:51} ≤ {1:51}', '{0:51} divides {1:51}', '{0:51}', '']) {
    withSymbol('Dvd.dvd', wrong, () => {
      assert.equal(formula(divides), divides.text)
      assert.equal(formula(nested), nested.text)
    })
  }
  assert.equal(formula(divides), 'p ∣ fact(n) + 1')
})

test('reversed arguments fall back', () => {
  withSymbol('Dvd.dvd', '{1:51} ∣ {0:51}', () => assert.equal(formula(divides), divides.text))
  const member = app('LEAN TEXT', 'Membership.mem', xs, a)
  withSymbol('Membership.mem', '{0:51} ∈ {1:51}', () => assert.equal(formula(member), member.text))
  const less = app('LEAN TEXT', 'LT.lt', a, b)
  withSymbol('LT.lt', '{1:51} < {0:51}', () => assert.equal(formula(less), less.text))
})

test('ambiguous grouping falls back', () => {
  const chain = app('(a = b) = c', 'Eq', app('a = b', 'Eq', a, b), c)
  assert.equal(formula(chain), '(a = b) = c')
  chain.text = 'LEAN TEXT'
  withSymbol('Eq', '{0:0} = {1:0}', () => assert.equal(formula(chain), chain.text)) // would be a = b = c
  const right = app('LEAN TEXT', 'HSub.hSub', a, app('b - c', 'HSub.hSub', b, c))
  withSymbol('HSub.hSub', '{0:0} - {1:0}', () => assert.equal(formula(right), right.text)) // would be a - b - c
})

test('unknown or incomplete trees keep the exact text', () => {
  const texts: Expr[] = [
    v('∀ (x : A), f x = x'),
    v('n✝'),
    app('a ≡ b [MOD n]', 'Nat.ModEq', n, a, b), // no table entry
    app('a ⊕ b', 'xor', a, b), // notation for a function we don't know
    app('(f ∘ g) a', 'Function.comp', v('f'), v('g'), a), // one argument too many
    { text: 'a ∣ b', head: 'Dvd.dvd' }, // arguments missing
    app('a ∣ ?', 'Dvd.dvd', a),
    app('a = fun x => x', 'Eq', a, v('fun x => x')),
    { text: 'a  b', args: [a, b] },
  ]
  for (const e of texts) assert.equal(formula(e), e.text)
})

test('names on Object.prototype and operator-like names are ordinary functions', () => {
  assert.equal(formula(app('constructor a', 'constructor', a)), 'constructor(a)')
  assert.equal(formula(app('a ⋆ b', 'constructor', a, b)), 'a ⋆ b')
  assert.equal(formula(app('Not a', 'Not', a)), 'Not(a)')
})

test('very deep trees fall back instead of crashing', () => {
  let deep: Expr = a
  for (let i = 0; i < 100_000; i++) deep = app('deep', 'Not', deep)
  assert.equal(formula(deep), 'deep')
})
