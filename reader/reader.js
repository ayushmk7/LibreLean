const byId = id => document.getElementById(id)
const { lines, steps } = JSON.parse(byId('data').textContent)
const dialog = document.querySelector('dialog')
let current = 0

function add(parent, tag, text, className) {
  const child = document.createElement(tag)
  child.textContent = text
  if (className) child.className = className
  parent.append(child)
  return child
}

const stepButtons = steps.map((step, index) => {
  const button = add(byId('steps'), 'button', '', 'step')
  add(button, 'span', index + 1, 'number')
  const body = add(button, 'span', '', 'description')
  add(body, 'strong', step.title)
  add(body, 'span', step.sentence)
  button.onclick = () => select(index)
  return button
})

const keywords = new Set(['theorem', 'by', 'intro', 'apply', 'exact'])
const codeLines = lines.map(({ text, number, stepIndex }) => {
  const row = add(byId('source'), stepIndex === null ? 'div' : 'button', '', 'line')
  add(row, 'span', number, 'line-number').ariaHidden = 'true'
  const code = add(row, 'code', '')
  for (const token of text.split(/(\b\w+\b)/)) {
    if (keywords.has(token)) add(code, 'span', token, 'keyword')
    else if (token === 'inj_comp' || token === 'Type') add(code, 'span', token, 'name')
    else if (/^(hf|hg|h)$/.test(token)) add(code, 'span', token, 'fact')
    else code.append(token)
  }
  if (stepIndex !== null) {
    row.setAttribute('aria-label', 'Line ' + number + ', ' + text.trim())
    row.onclick = () => select(stepIndex)
  }
  return row
})

function select(index) {
  if (index < 0 || index >= steps.length) return
  current = index
  const step = steps[index]
  const names = step.evidence.map(h => h.name)
  stepButtons.forEach((button, i) => button.setAttribute('aria-current', i === index ? 'step' : 'false'))
  codeLines.forEach((row, i) => {
    row.classList.toggle('active', lines[i].stepIndex === index)
    if (lines[i].stepIndex !== null) row.setAttribute('aria-pressed', String(lines[i].stepIndex === index))
    for (const fact of row.querySelectorAll('.fact')) {
      fact.classList.toggle('highlight', names.includes(fact.textContent) &&
        (lines[i].stepIndex === null || lines[i].stepIndex <= index))
    }
  })
  byId('progress').textContent = 'Step ' + (index + 1) + ' of ' + steps.length
  byId('previous').disabled = index === 0
  byId('next').disabled = index === steps.length - 1
  byId('before').textContent = step.before[0].target
  byId('after').textContent = step.after[0]?.target ?? '✓ No goals left'
  byId('after').classList.toggle('complete', !step.after.length)
  byId('role').textContent = !step.covered ? 'Template unavailable' : step.usesFacts.length ? 'Fact used' : 'Introduced'
  byId('facts').replaceChildren()
  for (const { name, type } of step.evidence) {
    const item = add(byId('facts'), 'code', '')
    add(item, 'b', name)
    item.append(' : ' + type)
  }
}

byId('previous').onclick = () => select(current - 1)
byId('next').onclick = () => select(current + 1)
document.addEventListener('keydown', event => {
  if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
  const target = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: steps.length - 1 }[event.key]
  if (typeof target === 'number') {
    event.preventDefault()
    select(target)
    if (stepButtons.includes(document.activeElement)) stepButtons[current].focus()
  }
})

function show(title) {
  byId('dialog-title').textContent = title
  byId('content').replaceChildren()
  dialog.showModal()
  return byId('content')
}
byId('close').onclick = () => dialog.close()
byId('status').onclick = () => {
  const panel = show('About this sample')
  add(panel, 'p', 'Lean 4.37.1 accepted Sample.lean with warnings treated as errors. This offline reader uses a saved trace of inj_comp. Opening it does not run Lean.')
  add(panel, 'p', steps.filter(s => s.covered).length + ' of ' + steps.length + ' steps match English templates. Lean checked the proof. The wording is hand-written and may contain errors.')
  add(panel, 'p', 'This trace does not include an axiom report.')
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
    if (!goals.length) add(panel, 'code', 'No goals left', 'complete')
    for (const goal of goals) {
      for (const {name, type} of goal.hyps) {
        const relevant = step.evidence.some(h => h.name === name && h.type === type)
        add(panel, 'code', name + ' : ' + type, relevant ? 'highlight' : '')
      }
      add(panel, 'code', '⊢ ' + goal.target, 'target')
    }
  }
  add(panel, 'p', 'Raw record ' + step.rawIndex + ' · Source bytes [' + step.startPos + ', ' + step.endPos + ')')
}
byId('copy').onclick = async () => {
  const text = lines.map(line => line.text).join('\n')
  try {
    await navigator.clipboard.writeText(text)
    byId('copy').previousElementSibling.textContent = 'Copied!'
    setTimeout(() => { byId('copy').previousElementSibling.textContent = 'Sample.lean' }, 1500)
  } catch {
    const area = add(show('Copy theorem'), 'textarea', text)
    area.readOnly = true
    area.select()
  }
}
select(0)
