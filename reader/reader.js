const byId = id => document.getElementById(id)
const data = JSON.parse(byId('data').textContent)
const dialog = document.querySelector('dialog')
const legacy = !data.documents
const documents = data.documents ?? [{ decl: 'inj_comp', status: 'checked', lines: data.lines, steps: data.steps }]
const fileName = data.fileName ?? 'Sample.lean'
const diagnostics = data.diagnostics ?? []
// Fail closed: only an explicit "no errors" opens a proof.
const failed = !legacy && (data.hasErrors !== false || diagnostics.some(d => d.severity === 'error'))
const standardAxioms = ['propext', 'Classical.choice', 'Quot.sound']
// The English heading and diagram describe this exact theorem, not anything that shares its name.
const illustrated = 'theorem inj_comp {A B C : Type} {f : A → B} {g : B → C} (hf : ∀ x y, f x = f y → x = y) (hg : ∀ x y, g x = g y → x = y) : ∀ x y, g (f x) = g (f y) → x = y := by'

let doc, lines, steps, stepButtons, codeLines, folds, foldOf, spans, verdict
let current = 0
let outline = false

function add(parent, tag, text, className) {
  const child = document.createElement(tag)
  child.textContent = text
  if (className) child.className = className
  parent.append(child)
  return child
}

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const hasFact = (hyps, { name, type }) => hyps.some(h => h.name === name && h.type === type)

function judge({ status, axioms = [], steps }) {
  const admitted = status === 'admitted' || axioms.includes('sorryAx')
  if (!['checked', 'admitted', 'partial'].includes(status) || !steps.length) {
    return { text: admitted ? 'Not fully proved' : 'No proof trace', tone: admitted ? 'bad' : 'warn', open: false,
      note: (admitted ? 'It relies on sorry. ' : '') + 'No usable step-by-step trace is available, so no explanation is shown.' }
  }
  const partial = status === 'partial'
  const missing = 'Some steps could not be recovered, so this explanation is incomplete.'
  if (admitted) return { text: 'Not fully proved', tone: 'bad', open: true,
    note: 'It relies on sorry, here or in something it uses.' + (partial ? ' ' + missing : '') }
  if (partial) return { text: 'Partial trace', tone: 'warn', open: true, note: missing }
  return { text: 'Checked by Lean', tone: 'ok', open: true, note: 'Lean accepted this proof.' }
}

function showVerdict() {
  byId('status-text').textContent = verdict.text
  byId('status').className = verdict.tone
  byId('trust').replaceChildren()
}
function trust(label, text, note, tone) {
  const cell = add(byId('trust'), 'div', '')
  add(cell, 'dt', label)
  const value = add(cell, 'dd', '')
  add(value, 'strong', text, tone)
  value.append(note)
}
function showWarnings(title, warnings) {
  const panel = byId('warnings')
  const notes = diagnostics.map(d => d.severity + ' at ' + d.line + ':' + d.column + ' · ' + d.message)
  panel.hidden = !warnings.length && !notes.length
  panel.classList.toggle('bad', failed)
  byId('warnings-title').textContent = title
  const list = panel.querySelector('ul')
  list.replaceChildren()
  for (const text of [...warnings, ...notes]) add(list, 'li', text)
}

/**
 * Which displayed lines each step covers. A line carries one stepIndex, but nested steps share lines,
 * so use UTF-8 byte ranges. The excerpt's file offset is accepted only if every step's text matches.
 */
function locate() {
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const size = text => encoder.encode(text).length
  const text = lines.map(l => l.text).join('\n')
  const bytes = encoder.encode(text)
  const bases = []
  for (let at = text.indexOf(steps[0].src); at >= 0; at = text.indexOf(steps[0].src, at + 1)) {
    const base = steps[0].startPos - size(text.slice(0, at))
    if (steps.every(s => s.startPos >= base && decoder.decode(bytes.subarray(s.startPos - base, s.endPos - base)) === s.src)) bases.push(base)
  }
  if (bases.length !== 1) return steps.map((_, i) => lines.map(l => l.stepIndex === i))
  let start = bases[0]
  const ranges = lines.map(l => {
    const range = [start, start + size(l.text)]
    start = range[1] + 1 // newline byte
    return range
  })
  return steps.map(s => ranges.map(([from, to]) => s.startPos < to && s.endPos > from))
}

const keywords = new Set(('theorem lemma def by intro apply exact have obtain refine constructor induction cases by_cases ' +
  'rcases with simp only rw omega subst decide fun at using calc show use assumption sorry').split(' '))

function renderSteps() {
  const list = byId('steps')
  list.replaceChildren()
  folds = []
  foldOf = []
  stepButtons = steps.map((step, index) => {
    const { depth = 0, branch = '', folded } = step
    if (folded) {
      const previous = steps[index - 1]
      if (!previous?.folded || (previous.branch ?? '') !== branch) {
        const fold = { count: 0, open: false, button: add(list, 'button', '', 'fold') }
        fold.button.style.setProperty('--depth', depth)
        fold.button.onclick = () => {
          fold.open = !fold.open
          refresh()
        }
        folds.push(fold)
      }
      foldOf[index] = folds.at(-1)
      foldOf[index].count++
    }
    const button = add(list, 'button', '', 'step')
    button.style.setProperty('--depth', depth)
    add(button, 'span', index + 1, 'number')
    const body = add(button, 'span', '', 'description')
    const tags = [branch, depth ? 'Nested, level ' + depth : ''].filter(Boolean).join(' · ')
    if (tags) add(body, 'span', tags, 'tags')
    add(body, 'strong', step.title)
    add(body, 'span', step.sentence, 'sentence')
    if (!step.covered) add(body, 'span', 'Fallback: no template covers this step', 'fallback')
    button.onclick = () => select(index)
    return button
  })
}

function renderSource() {
  const facts = new Set(steps.flatMap(s => [...s.before, ...s.after]).flatMap(g => g.hyps).filter(h => h.isProp).map(h => h.name))
  byId('source').replaceChildren()
  codeLines = lines.map(({ text, number, stepIndex }) => {
    const row = add(byId('source'), stepIndex === null ? 'div' : 'button', '', 'line')
    add(row, 'span', number, 'line-number').ariaHidden = 'true'
    const code = add(row, 'code', '')
    for (const token of text.split(/([\p{L}_][\p{L}\p{N}_'₀-₉]*)/u)) {
      if (keywords.has(token)) add(code, 'span', token, 'keyword')
      else if (token === doc.decl || token === 'Type') add(code, 'span', token, 'name')
      else if (facts.has(token)) add(code, 'span', token, 'fact')
      else code.append(token)
    }
    if (stepIndex !== null) {
      row.setAttribute('aria-label', 'Line ' + number + ', ' + text.trim())
      row.onclick = () => select(stepIndex)
    }
    return row
  })
}

const visible = index => !outline || !foldOf[index] || foldOf[index].open
function neighbour(from, direction) {
  for (let i = from + direction; i >= 0 && i < steps.length; i += direction) if (visible(i)) return i
}

// Apply fold state, then move off a step that was just hidden.
function refresh() {
  byId('outline').setAttribute('aria-pressed', String(outline))
  byId('full').setAttribute('aria-pressed', String(!outline))
  for (const { button, count, open } of folds) {
    button.hidden = !outline
    button.textContent = (open ? '▾ ' : '▸ ') + plural(count, 'step') + (open ? ' unfolded' : ' folded')
    button.setAttribute('aria-expanded', String(open))
  }
  stepButtons.forEach((button, i) => { button.hidden = !visible(i) })
  mark(visible(current) ? current : neighbour(current, -1) ?? neighbour(current, 1) ?? current)
}

function select(index) {
  if (!steps[index]) return
  current = index
  if (!visible(index)) foldOf[index].open = true
  refresh()
}

function keepVisible(container, child) {
  if (!child || child.hidden) return
  const outer = container.getBoundingClientRect()
  const inner = child.getBoundingClientRect()
  if (inner.top < outer.top || inner.height > outer.height) container.scrollTop += inner.top - outer.top
  else if (inner.bottom > outer.bottom) container.scrollTop += inner.bottom - outer.bottom
}

// An empty "after" list closes this step's goals, not necessarily the theorem.
function noGoals(index) {
  if (/\b(sorry|admit)\b/.test(steps[index].src)) return ['Admitted with sorry, not proved', 'admitted']
  const last = index === steps.length - 1 && steps.every(s => !s.depth && !s.branch)
  return [last ? '✓ No goals left' : '✓ Goal closed here', 'complete']
}
const goalLabel = (goal, i, goals) => 'Goal ' + (i + 1) + ' of ' + goals.length +
  (goal.tag && goal.tag !== '[anonymous]' ? ' · ' + goal.tag : '')

function showGoals(box, goals) {
  const [text, tone] = noGoals(current)
  box.className = goals.length ? '' : tone
  box.textContent = goals.length === 1 ? goals[0].target : goals.length ? '' : text
  if (goals.length > 1) goals.forEach((goal, i) => {
    const item = add(box, 'span', '', 'goal')
    add(item, 'small', goalLabel(goal, i, goals))
    item.append(goal.target)
  })
}

function showFacts(step) {
  const box = byId('facts')
  const dependencies = (step.dependencies ?? []).filter(d => steps[d.from])
  const known = step.before.flatMap(g => g.hyps)
  const used = step.evidence.filter(h => hasFact(known, h)).length
  byId('role').textContent = !step.covered ? 'Template unavailable'
    : !step.evidence.length ? (dependencies.length ? 'Facts used' : 'Evidence')
    : used === step.evidence.length ? (used === 1 ? 'Fact used' : 'Facts used') : used ? 'Evidence' : 'Introduced'
  box.replaceChildren()
  const write = (parent, { name, type }) => {
    const item = add(parent, 'code', '')
    add(item, 'b', name)
    item.append(' : ' + type)
  }
  for (const h of step.evidence) if (!hasFact(dependencies, h)) write(box, h)
  for (const d of dependencies) {
    const link = add(box, 'button', '')
    write(link, d)
    add(link, 'small', 'from step ' + (d.from + 1) + (d.folded ? ' (folded)' : ''))
    link.onclick = () => {
      select(d.from)
      stepButtons[d.from].focus({ preventScroll: true })
    }
  }
  if (!box.childElementCount) add(box, 'span', 'No local facts recorded for this step.')
}

function mark(index) {
  current = index
  const step = steps[index]
  const known = step.before.flatMap(g => g.hyps)
  const dependencies = (step.dependencies ?? []).filter(d => spans[d.from])
  const firstStepLine = lines.findIndex(l => l.stepIndex !== null)
  stepButtons.forEach((button, i) => button.setAttribute('aria-current', i === index ? 'step' : 'false'))
  codeLines.forEach((row, i) => {
    const active = spans[index][i]
    row.classList.toggle('active', active)
    if (lines[i].stepIndex !== null) row.setAttribute('aria-pressed', String(active))
    // Light up a name only where this step uses it or where that fact came from. Names can be reused.
    const names = [...step.evidence, ...dependencies].filter(h => {
      const sources = dependencies.filter(d => d.name === h.name && d.type === h.type)
      return active || (sources.length ? sources.some(d => spans[d.from][i]) : i < firstStepLine && hasFact(known, h))
    }).map(h => h.name)
    for (const fact of row.querySelectorAll('.fact')) fact.classList.toggle('highlight', names.includes(fact.textContent))
  })
  byId('progress').textContent = 'Step ' + (index + 1) + ' of ' + steps.length
  byId('previous').disabled = neighbour(index, -1) === undefined
  byId('next').disabled = neighbour(index, 1) === undefined
  showGoals(byId('before'), step.before)
  showGoals(byId('after'), step.after)
  showFacts(step)
  keepVisible(byId('steps'), stepButtons[index])
  keepVisible(byId('source'), codeLines[spans[index].indexOf(true)])
}

function openProof() {
  const ready = verdict.open && (!doc.definitions?.length || byId('expected').checked)
  byId('workspace').hidden = !ready
  if (ready) select(0)
  return ready
}

function openDocument(index) {
  doc = documents[index]
  ;({ lines, steps } = doc)
  verdict = judge(doc)
  outline = false
  current = 0
  const { decl, statement = '', axioms, warnings = [], definitions = [] } = doc
  const known = lines.map(l => l.text).join(' ').replace(/\s+/g, ' ').trim().startsWith(illustrated)
  byId('title').textContent = known ? 'Composition of injective functions' : decl
  byId('title').className = known ? '' : 'raw'
  byId('summary').hidden = !known
  byId('diagram').toggleAttribute('hidden', !known)
  byId('statement').hidden = known
  byId('statement').textContent = statement
  document.title = byId('title').textContent + ' · LibreLean'

  showVerdict()
  trust('Lean verdict', verdict.text, verdict.note, verdict.tone)
  const covered = steps.filter(s => s.covered).length
  trust('Template coverage', steps.length ? covered + ' of ' + plural(steps.length, 'step') : 'No steps',
    'Measures the wording, not the proof.', covered < steps.length ? 'warn' : '')
  const extra = (axioms ?? []).filter(a => !standardAxioms.includes(a))
  trust('Axioms', !axioms ? 'Not reported' : extra.length ? plural(extra.length, 'extra assumption') : axioms.length ? 'Standard only' : 'None',
    (axioms ?? []).join(', '), extra.length ? 'bad' : '')
  const count = warnings.length + diagnostics.length
  trust('Safety warnings', legacy ? 'Not reported' : count ? String(count) : 'None found', '', count ? 'warn' : '')
  showWarnings('Check before relying on this theorem', warnings)

  const panel = byId('definitions')
  panel.hidden = !definitions.length
  panel.open = true
  byId('expected').checked = false
  byId('confirm').hidden = byId('confirm-note').hidden = !verdict.open
  byId('definition-list').replaceChildren()
  for (const { name, body } of definitions) {
    add(byId('definition-list'), 'h3', name)
    add(byId('definition-list'), 'code', body)
  }

  byId('workspace').hidden = true
  if (!verdict.open) return
  byId('file').textContent = fileName
  spans = locate()
  renderSteps()
  renderSource()
  byId('detail').hidden = !folds.length
  openProof()
}

byId('theorem').onchange = event => openDocument(Number(event.target.value))
byId('expected').onchange = () => {
  if (!openProof()) return
  byId('definitions').open = false
  stepButtons[current].focus({ preventScroll: true })
}
for (const id of ['outline', 'full']) byId(id).onclick = () => {
  outline = id === 'outline'
  for (const fold of folds) fold.open = false
  refresh()
}
byId('previous').onclick = () => select(neighbour(current, -1))
byId('next').onclick = () => select(neighbour(current, 1))
document.addEventListener('keydown', event => {
  if (dialog.open || byId('workspace').hidden || event.altKey || event.metaKey || event.ctrlKey ||
      event.target.closest('select, input, textarea')) return
  const move = { ArrowLeft: [current, -1], ArrowRight: [current, 1], Home: [-1, 1], End: [steps.length, -1] }[event.key]
  if (!move) return
  event.preventDefault()
  select(neighbour(...move))
  if (stepButtons.includes(document.activeElement)) stepButtons[current].focus()
})

function show(title) {
  byId('dialog-title').textContent = title
  byId('content').replaceChildren()
  dialog.showModal()
  return byId('content')
}
byId('close').onclick = () => dialog.close()
byId('status').onclick = () => {
  const panel = show('About this result')
  add(panel, 'p', verdict.text + '. ' + verdict.note)
  add(panel, 'p', 'This offline page uses a saved analysis of ' + fileName + '. Opening it does not run Lean.')
  if (failed || !documents.length) return
  add(panel, 'p', steps.filter(s => s.covered).length + ' of ' + plural(steps.length, 'step') + ' match English templates. The wording may contain errors.')
  add(panel, 'p', legacy ? 'This trace does not include an axiom report.'
    : 'An absence of warnings does not show that the theorem means what its name suggests.')
}
byId('shortcuts').onclick = () => {
  const panel = show('Keyboard shortcuts')
  for (const [key, action] of [['←', 'Previous step'], ['→', 'Next step'], ['Home', 'First step'], ['End', 'Last step'], ['Esc', 'Close dialog']]) {
    const line = add(panel, 'p', action, 'row')
    add(line, 'kbd', key)
  }
}
byId('context').onclick = () => {
  const step = steps[current]
  const panel = show('Step ' + (current + 1) + ' · ' + step.src)
  for (const [phase, goals] of [['Before', step.before], ['After', step.after]]) {
    add(panel, 'h3', phase)
    if (!goals.length) add(panel, 'code', ...noGoals(current))
    for (const [i, goal] of goals.entries()) {
      if (goals.length > 1) add(panel, 'p', goalLabel(goal, i, goals))
      for (const {name, type} of goal.hyps) {
        const relevant = hasFact([...step.evidence, ...step.dependencies ?? []], { name, type })
        add(panel, 'code', name + ' : ' + type, relevant ? 'highlight' : '')
      }
      add(panel, 'code', '⊢ ' + goal.target, 'target')
    }
  }
  if (step.usesLemmas.length) {
    add(panel, 'h3', 'Lemmas in the proof term')
    for (const name of step.usesLemmas) add(panel, 'code', name)
  }
  add(panel, 'p', 'Raw record ' + step.rawIndex + ' · Source bytes [' + step.startPos + ', ' + step.endPos + ')')
}
byId('copy').onclick = async () => {
  const text = lines.map(line => line.text).join('\n')
  try {
    await navigator.clipboard.writeText(text)
    byId('file').textContent = 'Copied!'
    setTimeout(() => { byId('file').textContent = fileName }, 1500)
  } catch {
    const area = add(show('Copy theorem'), 'textarea', text)
    area.readOnly = true
    area.select()
  }
}

if (failed || !documents.length) {
  verdict = failed
    ? { text: 'Not checked', tone: 'bad', note: 'Lean reported errors or the analysis failed, so no proof is shown.' }
    : { text: 'Nothing to show', tone: 'warn', note: 'The analysis found no theorems in this file.' }
  byId('chooser').hidden = true
  byId('title').textContent = failed ? 'This file could not be checked' : 'No theorems found'
  document.title = byId('title').textContent + ' · LibreLean'
  showVerdict()
  trust('Lean verdict', verdict.text, verdict.note, verdict.tone)
  showWarnings('Diagnostics for ' + fileName, [])
} else {
  documents.forEach(({ decl }, i) => { add(byId('theorem'), 'option', decl).value = i })
  openDocument(0)
}
