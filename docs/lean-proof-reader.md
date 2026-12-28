# Lean proof reader: full spec and plan

24 December 2026

A local web app that explains Lean 4 proofs as a written proof, slides or a line-by-line stepper. Lean supplies the facts and fixed templates supply the wording. No model ever writes text.

- **Part A** describes the planned reader. See the [project handoff](progress.md) for completed checkpoints and [architecture](architecture.md) for the implementation.
- **Part B** is the later work: training data and small neural networks. Don't build it in the first pass.
- **Appendices** hold tested code and a sample file.

---

# Part A: the build

## 1. What it is

The user is one person, on their own machine, who knows maths and CS and wants to read Lean proofs written by someone else, often an AI.

### Rules that can't be broken

1. **No LLM, no generated text and no internet calls at runtime.** The same input always gives the same output, byte for byte.
2. **Every sentence links to its source.** Clicking a sentence highlights the Lean lines it came from and shows the proof state before and after.
3. **Never guess.** If no template covers a step, show the fallback sentence and mark it. Don't drop the step or invent a reason.
4. **Keep the proof's own route.** Steps can be folded, never reordered or replaced by a different argument.
5. **Show Lean's verdict first.** Errors, `sorry` and the axioms used appear above any prose. If the file has errors, don't call the result a proof.

### Not in version one

- Explaining why an idea is clever, or giving intuition beyond what the proof's structure shows.
- Deciding whether a theorem means what its name says. The app flags warning signs; the reader decides.
- Accounts, hosting, editing Lean in the browser, or projects with thousands of files.
- Anything in Part B.

## 2. Outputs

The user picks a theorem, an output and a detail level. All outputs read the same proof plan, so they can't disagree.

| Output | What the reader gets | Exports |
| --- | --- | --- |
| Proof | Theorem, definitions used, then a proof in paragraphs with typeset maths | `.tex`, PDF, Markdown |
| Slides | A deck to present, following the slide rules below | Beamer `.tex`, PDF, one HTML file |
| Stepper | Lean on the left; facts held and goals left on the right; Previous and Next | One HTML file |

| Detail level | What it keeps |
| --- | --- |
| Outline | Strategy, cases and the facts that matter, chosen by the rule in section 6 |
| Standard (default) | Every step in the main proof; side proofs folded into a phrase such as "by arithmetic" |
| Full | Every step, including side proofs |

### Slide rules

1. Theorem in words, with the Lean statement small underneath.
2. Definitions the statement depends on, at most two per slide.
3. Strategy, read off the proof's shape: induction, contradiction, cases, giving a witness, or direct.
4. One slide per block of the plan, at most four steps. Each has a "We know" column, a "To show" box and the new facts highlighted.
5. Each case or induction branch starts a new slide, with a small map showing which branch it is.
6. Last slide: what was proved, the axioms used and any steps not covered by a template.

If a slide overflows, split it at a step boundary. Never shrink the text.

### Example of the wording

A small template script produced this from real Lean output, with no AI. The lemma names came from a short hand-written glossary.

> By positivity of the factorial, 2 ≤ n! + 1. By the existence of prime factors, there is p such that p is prime and p divides n! + 1. We claim p works; it remains to show n < p. By the ordering of the naturals, it suffices to show not (p ≤ n). Suppose, for contradiction, that p ≤ n. By the divisibility lemma for factorials, p divides n!. By divisibility of sums, p divides 1. By the bound on divisors, p ≤ 1. This is a contradiction.

## 3. How it works

```mermaid
flowchart LR
  L[Lean file] --> E[1. Extract]
  E --> C[2. Clean]
  C --> P[3. Plan]
  P --> W[4. Word]
  W --> K[5. Check]
  K --> R[6. Render]
  R --> A[Written proof]
  R --> B[Slides]
  R --> D[Stepper]
```

Each stage reads and writes JSON files, so any stage can be tested alone.

1. **Extract.** A Lean program compiles the file and walks Lean's info trees, the record Lean keeps of every tactic. For each step it returns the goals before and after, and the lemmas and facts used. Appendix B has a tested version.
2. **Clean.** Keep only real tactics. Drop wrappers such as `tacticSeq` and `byTactic`, and duplicates that cover the same text. A tactic inside another one's text is a side proof and becomes its child. Comparing the goals before and after gives new facts, changed goals and closed goals.
3. **Plan.** Build the proof tree. A tactic that leaves several goals opens branches; use goal ids to put later steps in the right one. `have`, cases and induction branches become blocks.
4. **Word.** Apply the template for each tactic, then tidy up: merge repeated openers, and join two short steps when the second uses only the first.
5. **Check.** Run the safety checks in section 5. A sentence that fails is replaced by the fallback.
6. **Render.** Produce the proof, slides or stepper.

### Stack

- Extractor: Lean 4, tested on version 4.37.1.
- Everything else: TypeScript. A small Node server on localhost runs Lean; the interface is Vite and React with KaTeX, all bundled locally.
- PDF: call `pdflatex` if it is installed. Otherwise offer the `.tex` file and say why there is no PDF.
- For a file inside a Lake project, run the extractor with `lake env` in that project so its imports and Mathlib resolve.
- Compiling Lean can run code from the file. Only open files you trust, and say so in the interface.

### Interface

One screen. Left: open or paste a Lean file, then choose a theorem. Centre: the chosen output, with switches for output and detail level. Right: the Lean source and proof state for the selected sentence. A strip along the top shows Lean's verdict, the axioms, any statement warnings and coverage, for example "9 of 9 steps covered".

### Plan format

```typescript
type Expr = { text: string; head?: string; args?: Expr[] } // head = constant name
type Hyp = { name: string; type: Expr; isProp: boolean }
type Goal = { id: string; tag: string; target: Expr; hyps: Hyp[] }
type Step = {
  tactic: string; src: string; range: [number, number]
  before: Goal[]; after: Goal[]
  newFacts: Hyp[]; closed: string[]
  usesLemmas: string[]     // from the proof term, not the source text
  usesFacts: string[]
  side: Step[]             // nested proofs
  covered: boolean         // false = fallback sentence
}
type Block = {
  kind: "main" | "case" | "have"; title: string
  steps: (Step | Block)[]
}
```

## 4. Templates and symbols

### Sentence templates

Keep them in one table in code, one entry per tactic. Braces mark values from the proof state.

| Tactic | Sentence |
| --- | --- |
| `intro` an object | Let {x} be arbitrary. |
| `intro` a statement | Assume {P}. |
| `intro` when the goal is not P | Suppose, for contradiction, that {P}. |
| `have` | By {reason}, {new fact}. |
| `obtain`, `rcases` | By {reason}, there is {x} such that {properties}. |
| `refine`, `use` on "there exists" | We claim {witness} works; it remains to show {goals}. |
| `apply` | By {reason}, it suffices to show {goals}. |
| `constructor` | We prove {goal 1} and {goal 2} separately. |
| `rw` | Rewriting with {equation}, we must show {goal}. |
| `simp`, `simp only` | Unfolding or simplifying, we must show {goal}. |
| `omega`, `linarith`, `nlinarith` | This follows by arithmetic. |
| `ring`, `norm_num`, `decide` | This follows by direct calculation. |
| `induction` | We argue by induction on {x}. |
| `cases`, `by_cases` | We consider {n} cases. |
| `exact`, `assumption` | This is {reason}, or "This is a contradiction" if the goal was False. |
| `calc` | A displayed chain of relations, one reason per line. |
| `sorry` | **Gap:** the Lean proof leaves this unproved. |

**Fallback for any other tactic:** "The Lean step {tactic} reduces {old goal} to {new goals}." If it closes the goal, say that instead; if it only adds facts, name them. Lean reports the goals for every tactic, so this always works. Mark the sentence as not covered.

### Which templates to write first

A rough text search counted how often each tactic is used in Mathlib and in four blueprint projects (PFR, Carleson, FLT, LeanAPAP). Shares are of the tactics the search recognised.

| Templates written, most common first | Mathlib covered | Projects covered |
| --- | --- | --- |
| 10 | 72% | 67% |
| 20 | 86% | 82% |
| 30 | 92% | 90% |

Start with `rw`, `simp`, `exact`, `have`, `apply`, `refine`, `obtain` and `intro`. After the first build, add `simpa`, `ext`, `let`, `simp_rw`, `gcongr`, `congr`, `convert` and `change`.

### How to write a template

1. Pull about 20 real uses of the tactic with the extractor.
2. Group them by what changed: new fact, new goal or goal closed.
3. Write one sentence per group, borrowing phrasing from human-written blueprints.
4. Test it on 20 uses you haven't looked at.

### Naming a reason

Take the lemmas and facts from `usesLemmas` and `usesFacts`. Hide logical plumbing with a short list, such as `Iff.mp`, `And.left`, `congrArg`, `of_decide_eq_true` and names containing `_proof_`. Then name what's left, using the first that exists:

1. An entry in the user's `glossary.yaml`, such as `dvd_fact: the divisibility lemma for factorials`.
2. The lemma's docstring in Lean, if it is one short sentence. Only about 16% of Mathlib theorems have one.
3. The lemma's statement, put into words by the same rules.
4. The lemma's Lean name in code font.

### Turning expressions into maths

Don't use regular expressions on printed text. Extend the extractor to output each expression as a tree, then look up its head constant in a symbol table: `Dvd.dvd` becomes "divides" in prose and a vertical bar in formulas. Hide type class instances and implicit arguments. Users can add entries, such as `IsPrime: "{0} is prime"`. With no entry, show Lean's own printed text in code font.

Start with about 50 symbols: equality, order, arithmetic, logic, sets, divisibility, functions, sums and lists.

## 5. Safety checks

### What can go wrong

| Kind of wrong | How likely | What handles it |
| --- | --- | --- |
| The proof itself is invalid | Close to zero | Lean checks it; errors, `sorry` and axioms are shown |
| An invented step or fact | Close to zero by design | Nothing generates text |
| A sentence misstates a real step | The main risk, not measured yet | Checks 1 to 4 |
| The outline hides a step that mattered | Fairly often | Checks 5 to 7 |
| The theorem doesn't mean what its name says | Depends on the file | Checks 8 to 12, then the reader |

### A sentence misstates a step

1. **Reason check.** Every reason must come from the proof term, through `usesLemmas` and `usesFacts`. Never take it from the source text. This was tested on the sample file: for the last step of the primes proof, Lean reports `hp` and `h4`, although `h4` never appears in that line.
2. **Trace check.** Every formula in the output must trace back to an expression Lean reported for that step. If one doesn't, the build fails.
3. **Translate-back check.** Parse each worded formula back into an expression with a small parser built from the symbol table, and compare it with the original. If they differ, or the wording could mean two things, show Lean's own text.
4. **Template review.** Someone who knows Lean reads each template against real examples once. Record who and when beside the template.

### The outline hides a step that mattered

5. **Fold, never delete.** Show "3 steps folded", and open them with one click. In PDFs, print the count.
6. **Never fold** cases, the start of a contradiction, a chosen witness, a `sorry` or a fallback sentence.
7. **Gap check.** If a visible step uses a fact from a folded step, state it in the sentence: "using p ∣ n! (folded)".

### The theorem doesn't mean what its name says

Show these as warnings above the theorem, never as proof that it is wrong.

8. **Unused hypotheses.** Catches a "Goldbach" theorem that never needed "n is even". Lean's own linter reports these.
9. **Contradictory hypotheses.** Try to prove False from the hypotheses with `omega` and `simp`, with a short time limit. Catches theorems that are true of nothing, such as `n < 0` for a natural number. Finding nothing doesn't show the hypotheses are consistent.
10. **Number traps.** Flag division and subtraction on natural numbers, integer division, and division where the denominator could be zero. Catches `3 / 2 = 1`.
11. **Extra assumptions.** List `sorry` and any axiom beyond `propext`, `Classical.choice` and `Quot.sound`.
12. **Definitions.** List every definition of the project's own that the statement rests on, in words. The reader ticks "This is what I expected" before the proof opens.

A wrong definition that looks reasonable will pass checks 8 to 11. Only the reader can catch it.

### Measuring the error rate

Small error rates add up. If errors are independent, a 50-step proof has this chance of at least one wrong sentence:

| Sentences that are correct | Chance of at least one wrong |
| --- | --- |
| 99% | About 39% |
| 99.9% | About 5% |
| 99.99% | About 0.5% |

Aim for 99.9%. Check random sentences from real proofs against their Lean steps: 300 correct in a row gives about 95% confidence that the error rate is under 1%. Getting to 0.1% takes about 3,000, so the automatic checks have to do most of the work.

Until it's measured, describe the output as "every step comes from a Lean-checked proof; the wording may contain errors".

## 6. Outline rule

Keep cases, `have` facts, any fact used twice or more, and everything in check 6. Fold the rest. This is also the baseline that any model in Part B has to beat.

## 7. Build order

The stages below describe the intended build order. The [third checkpoint](progress.md) implements the automatic checks through stage 5. Human review is pending. Run the [tests](testing.md) after each change and keep the saved sample usable without Lean installed.

1. Save the two appendix files, run the extractor and check the output parses.
2. Extend the extractor: expression trees, axioms per theorem, and errors and warnings as JSON.
3. Clean and plan stages, with tests.
4. Templates, glossary and symbol table, with tests.
5. Checks 1 to 3, then 5 to 12. Check 4 is for a person; leave a blank record beside each template.
6. Tiny theorems: about 100, a few per tactic, each with its expected sentence. Run them as tests.
7. Stepper, then written proof, then slides.
8. Exports, then a README with setup and known limits.

### Known traps

- Positions from Lean are UTF-8 byte offsets. JavaScript strings aren't, so convert before highlighting.
- Lean must be on the `PATH`, or the extractor fails with "no such file".
- One tactic can appear several times under wrapper nodes. The sample file gives 154 raw records for far fewer real steps.
- Tactic names in the output are internal, for example `tacticHave__`, and can change between Lean versions. Map them in one file.
- An empty "after" list means those goals are closed, not that the whole theorem is done.
- Structured tactics such as `induction` can include references from nested steps. Keep aggregate uses separate from directly attributed uses. Subtracting every child reference can erase a lemma used by both parent and child.
- `simp` and `rw` steps can report only plumbing, or nothing. Then use the "simplifying" sentence with no reason.
- The extractor has been tested only on files without Mathlib. Try one Mathlib file early.

### Done when

- [ ] The three sample theorems (`inj_comp`, `exists_prime_gt`, `len_app`) produce all three outputs with every step covered.
- [x] Two runs on the same file give identical output.
- [ ] Every sentence highlights the right Lean text, including lines with symbols such as ∃ and ℕ.
- [x] Every reason shown is in that step's `usesLemmas` or `usesFacts`.
- [x] A formula altered on purpose fails the trace check.
- [x] A symbol entry broken on purpose fails the translate-back check and shows Lean's text.
- [x] A visible step that uses a folded fact names that fact.
- [x] A file with `sorry` shows a gap in the prose and a warning at the top.
- [x] A file with an error shows the error and no proof.
- [x] Each trap in checks 8 to 11 has a test theorem that triggers its warning.
- [x] An unknown tactic gives the fallback sentence and lowers the coverage figure.
- [ ] No slide overflows, and every slide starts and ends on a step boundary.
- [x] The app works with the network turned off.

---

# Part B: data and small models

## 8. Where neural networks fit

A network may rank, label or select things Lean already produced. It may never write a sentence, a formula or a reason. A wrong choice can then make the output less readable, but can't add a false step.

| Job | Model | Rule used without it |
| --- | --- | --- |
| Choose which steps matter in the outline | Logistic regression, then a small graph neural network | The outline rule in section 6 |
| Suggest a glossary name for a lemma | Small embedding model that finds the nearest named lemma | Docstring, then statement, then Lean name |
| Choose where to break slides and paragraphs | Small sequence classifier | Break at blocks, at most four steps |

- Each model has its own switch, off by default.
- Suggested names go into the glossary only when the user accepts them, because the nearest lemma may be a different one.
- Run models locally on the CPU with pinned weights, so the same input still gives the same output.
- Skip CNNs. They suit grids such as images, where neighbours are related. In a proof, line 200 may depend on line 3, which suits a graph network.

## 9. Real data: matching written proofs to Lean

A Lean blueprint is a written version of a formal proof. If its author wrote about a step, the step matters. If they skipped it, it's probably housekeeping.

Matching theorem to theorem is nearly done, because blueprints carry a `\lean{name}` tag on each entry. Matching steps inside a proof is the real work. Citations give a head start: when the prose cites a lemma, look for its Lean name in the Lean proof.

| Project | Paired proofs | Citations in prose | Found in the Lean proof | Proofs with a match |
| --- | --- | --- | --- | --- |
| [PFR](https://github.com/teorth/pfr) | 124 | 303 | 62% | 92 |
| [Carleson](https://github.com/fpvandoorn/carleson) | 136 | 153 | 43% | 53 |
| [FLT](https://github.com/ImperialCollegeLondon/FLT) | 69 | 35 | 46% | 12 |
| [LeanAPAP](https://github.com/YaelDillies/LeanAPAP) | 10 | 8 | 88% | 5 |
| **Total** | **339** | **499** | **about 56%** | **162** |

These are estimates from a text search on 23 December 2026 that needed an exact, unambiguous name. All four projects use the Apache 2.0 licence.

### Extract both sides

- **Written side:** read the blueprint LaTeX, pair each proof with its `\lean` tag and split it into sentences. Keep formulas and citations attached.
- **Lean side:** run the extractor inside each project and keep the main steps, with side proofs folded in.
- **First hurdle:** these projects use Mathlib and different Lean versions. Get PFR working before the others.

### Score every sentence against every step

| Evidence | Starting weight |
| --- | --- |
| The sentence cites a lemma in the step's `usesLemmas` | 5 |
| A formula shares its main symbols with the step's new fact or goal | up to 3 |
| A proof word fits the tactic: "induction", "suppose not", "it suffices" | 2 |
| Both sit at a similar point in the proof | up to 1 |

### Find the best overall match

This is dynamic programming, like edit distance. `S[i][j]` is the best score using the first `i` sentences and `j` steps. `M[i][j]` is the best score where sentence `i` is matched to step `j`.

```
M[i][j] = score(i, j) - 1.5 + max(
  S[i-1][j-1],   // sentence i starts here
  M[i][j-1]      // sentence i also covered the step before
)
S[i][j] = max(
  S[i-1][j],     // sentence i has no step
  S[i][j-1],     // step j isn't mentioned
  M[i][j]        // they match
)
S[0][j] = S[i][0] = 0;  M[0][j] = M[i][0] = -infinity
```

The 1.5 is a penalty that stops weak matches. The cost is O(sentences × steps) per proof.

This assumes both sides go in the same order. Lean often works backwards from the goal, so fix citation matches first, even if they cross, then align the stretches between them.

### Turn matches into labels

- **Matters:** a strong match, meaning a citation or a clear formula match.
- **Probably housekeeping:** no match, in a proof where most sentences did match.
- **Unknown:** everything else. Leave these out of training. No match often means the matcher missed it.

### Check by hand

Label 40 proofs, at least 10 from Carleson, without looking at the matcher's answer. Use them only for testing. Relabel 10 a week later: how often you agree with yourself is about the best a model can do.

**Go on only if** at least 80% of the matcher's "matters" labels agree with yours. Otherwise fix the scores.

## 10. Artificial data

No LLM is needed. Lean checks that every generated proof is still valid.

| Dataset | How it's made | Labels it gives | Used for |
| --- | --- | --- | --- |
| Tiny theorems | About 100 by hand, a few per tactic | The expected sentence | Template tests, in Part A |
| Padded proofs | Add steps that do nothing to a real proof, such as an unused `have` | Added steps are housekeeping | Pretraining |
| Inlined lemmas | Where theorem B uses lemma A, paste A's proof into B | A's statement matters; the steps inside it are detail | Pretraining |
| Fake written proofs | Run the templates on a Lean proof, then delete some sentences | Which sentence came from which step | Testing the matcher's code |

Inlined lemmas are the most useful. Mathlib has about 190,000 theorems, so they could give far more examples than the 339 blueprint pairs.

### How to generate them

1. Pick proofs that compile and have 5 to 60 steps.
2. Make the change with a script: a padding step at a random point, or one lemma inlined as `have name : statement := by ...`.
3. Recompile. Throw away anything with an error, and any padding step that a later step ends up using.
4. Save the Lean text, the labels, the source theorem and the random seed.

Use several kinds of padding: unused facts, a rewrite and its reverse, a goal restated, and one step split into two.

### Where it misleads

- **It's too easy.** A model can learn to spot the padding without learning what matters. Keep padded proofs under a quarter of the artificial set.
- **Labels are approximate.** Some lemmas are named for reuse, not because a reader would care.
- **Fake prose matches your own templates.** Passing that test shows the matcher's code works, not that it handles human writing.
- **Leaks.** Keep every version of one theorem in the same split. Never build artificial data from Carleson or the 40 hand-labelled proofs.

## 11. Training and testing

1. **Rule:** the outline rule in section 6.
2. **Logistic regression** on features of each step: tactic, times its result is used, side-proof size, how much the goal changed, depth, and whether it uses a project lemma or a Mathlib one.
3. **Graph neural network,** two or three layers, with steps as nodes and "uses the result of" as edges, taken from `usesFacts`.

- Pretrain on the artificial data, then fine-tune on the PFR, FLT and LeanAPAP pairs.
- Test only on real proofs: Carleson and the 40 hand-labelled ones. Keep any hand-labelled proof out of training.
- Train once without the artificial data. If the scores are the same, drop it.
- Measure how many of the steps you marked are in the model's top picks, when it may pick as many as you did.
- Ship a model only if it clearly beats the rule. A few hundred real proofs is small for a graph network, so logistic regression may well win. If it does, ship that.

## 12. Order of work

- [ ] Part A finished
- [ ] Extractor runs on one PFR file, then all of PFR
- [ ] 300 random sentences from real proofs checked by hand
- [ ] Fake written proofs made, and the matcher recovers them
- [ ] PFR sentences matched to steps
- [ ] 40 proofs labelled by hand
- [ ] Matcher reaches 80% agreement
- [ ] Carleson, FLT and LeanAPAP added
- [ ] Rule and logistic regression compared
- [ ] Padded proofs and inlined lemmas made, only if there's room to improve
- [ ] Graph network trained, with and without artificial data
- [ ] Winner put behind the outline switch

---

# Sources to use

| Source | Use it for | Note |
| --- | --- | --- |
| [Verbose Lean](https://github.com/PatrickMassot/verbose-lean4) | Template wording | Lean tactics in controlled English. Apache 2.0 |
| [Informath](https://grammaticalframework.github.io/informath) | Turning statements and formulas into words | Rule-based, and supports Lean. Check its licence before copying code |
| [Mathlib tactic list](https://leanprover-community.github.io/mathlib-manual/html-multi/Tactics/All-tactics) | Checking what each tactic does | Generated from Mathlib |
| [Mathlib](https://github.com/leanprover-community/mathlib4) | Real tactic uses, docstrings, inlined lemmas | |
| [Lean Proof Reader](https://github.com/ayaka209/lean-proof-notes) | A similar tool that also avoids AI models | Read its notes on limits first |
| [Paperproof](https://github.com/Paper-Proof/paperproof) | Ideas for showing goals and facts | Runs in VS Code |
| [Herald](https://arxiv.org/abs/2410.10878) | **Avoid for wording and labels** | Its proof text comes from an LLM |

---

# Appendix A: sample file

Save as `proofs/samples/Sample.lean`. Lean 4.37.1 accepts it as is.

```lean
theorem inj_comp {A B C : Type} {f : A → B} {g : B → C}
    (hf : ∀ x y, f x = f y → x = y)
    (hg : ∀ x y, g x = g y → x = y) :
    ∀ x y, g (f x) = g (f y) → x = y := by
  intro x y h
  apply hf
  apply hg
  exact h

def IsPrime (p : Nat) : Prop :=
  2 ≤ p ∧ ∀ m, m ∣ p → m = 1 ∨ m = p

def fact : Nat → Nat
  | 0     => 1
  | n + 1 => (n + 1) * fact n

theorem fact_pos (n : Nat) : 0 < fact n := by
  induction n with
  | zero => decide
  | succ n ih => exact Nat.mul_pos (Nat.succ_pos n) ih

theorem dvd_fact {p n : Nat} (hp : 0 < p) (h : p ≤ n) : p ∣ fact n := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases e : p = n + 1
    · subst e; exact Nat.dvd_mul_right _ _
    · exact Nat.dvd_trans (ih (by omega)) (Nat.dvd_mul_left _ _)

theorem exists_prime_factor (n : Nat) (hn : 2 ≤ n) :
    ∃ p, IsPrime p ∧ p ∣ n := by
  induction n using Nat.strongRecOn with
  | ind n ih =>
    by_cases h : ∀ m, m ∣ n → m = 1 ∨ m = n
    · exact ⟨n, ⟨hn, h⟩, Nat.dvd_refl n⟩
    · have ⟨m, hm⟩ := Classical.not_forall.mp h
      have hd : m ∣ n := Classical.byContradiction fun c => hm (fun d => absurd d c)
      have hne : ¬(m = 1 ∨ m = n) := fun c => hm (fun _ => c)
      have hle := Nat.le_of_dvd (by omega) hd
      have h0 : m ≠ 0 := by
        intro c; subst c; have := Nat.eq_zero_of_zero_dvd hd; omega
      have ⟨p, hp, hpm⟩ := ih m (by omega) (by omega)
      exact ⟨p, hp, Nat.dvd_trans hpm hd⟩

theorem exists_prime_gt (n : Nat) : ∃ p, n < p ∧ IsPrime p := by
  have h2 : 2 ≤ fact n + 1 := Nat.succ_le_succ (fact_pos n)
  obtain ⟨p, hp, hdvd⟩ := exists_prime_factor (fact n + 1) h2
  refine ⟨p, ?_, hp⟩
  apply Nat.lt_of_not_le
  intro hle
  have h1 : p ∣ fact n := dvd_fact (Nat.lt_of_lt_of_le (by decide) hp.1) hle
  have h3 : p ∣ 1 := (Nat.dvd_add_right h1).mp hdvd
  have h4 : p ≤ 1 := Nat.le_of_dvd (by decide) h3
  exact absurd hp.1 (by omega)

def len {A : Type} : List A → Nat
  | []      => 0
  | _ :: xs => len xs + 1

def app {A : Type} : List A → List A → List A
  | [],      ys => ys
  | x :: xs, ys => x :: app xs ys

theorem len_app {A : Type} (xs ys : List A) :
    len (app xs ys) = len xs + len ys := by
  induction xs with
  | nil =>
    simp only [app, len]
    omega
  | cons x xs ih =>
    simp only [app, len]
    rw [ih]
    omega
```

# Appendix B: working extractor

Save as `ProofExtract.lean` and run:

```bash
lean --run ProofExtract.lean proofs/samples/Sample.lean
```

It prints steps as JSON on standard output, and Lean's messages on standard error. `usesLemmas` and `usesFacts` come from the proof term.

```lean
import Lean
open Lean Elab Meta

structure Hyp where
  name : String
  type : String
  isProp : Bool
  deriving ToJson
structure GoalJ where
  id : String
  tag : String
  hyps : Array Hyp
  target : String
  deriving ToJson
structure Step where
  decl : String
  kind : String
  src : String
  startPos : Nat
  endPos : Nat
  before : Array GoalJ
  after : Array GoalJ
  usesLemmas : Array String
  usesFacts : Array String
  deriving ToJson

def goalJ (g : MVarId) : MetaM GoalJ := g.withContext do
  let mut hs := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    hs := hs.push { name := toString d.userName, type := toString (← ppExpr d.type), isProp := ← isProp d.type }
  return { id := toString g.name, tag := toString (← g.getTag), hyps := hs, target := toString (← ppExpr (← instantiateMVars (← g.getType))) }

/-- Theorems and local facts in the proof term this step assigned to goal `g`. -/
def usesOf (g : MVarId) : MetaM (Array String × Array String) := g.withContext do
  let e ← instantiateMVars (.mvar g)
  if e == .mvar g then return (#[], #[])
  let env ← getEnv
  let mut ls := #[]
  for c in e.getUsedConstants do
    if let some (.thmInfo _) := env.find? c then ls := ls.push (toString c)
  let mut fs := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    if e.containsFVar d.fvarId then
      if ← isProp d.type then fs := fs.push (toString d.userName)
  return (ls, fs)

partial def walk (src : String) (ctx? : Option ContextInfo) (t : InfoTree) (acc : Array Step) : IO (Array Step) := do
  match t with
  | .context c t => walk src (c.mergeIntoOuter? ctx?) t acc
  | .hole _ => return acc
  | .node i cs =>
    let mut acc := acc
    if let (some ctx, .ofTacticInfo ti) := (ctx?, i) then
      if let some r := ti.stx.getRange? (canonicalOnly := true) then
        let run (m : MetavarContext) (gs : List MVarId) :=
          ({ ctx with mctx := m } : ContextInfo).runMetaM {} (gs.toArray.mapM goalJ)
        let b ← run ti.mctxBefore ti.goalsBefore
        let a ← run ti.mctxAfter ti.goalsAfter
        let us ← ({ ctx with mctx := ti.mctxAfter } : ContextInfo).runMetaM {} (ti.goalsBefore.toArray.mapM usesOf)
        let ls := us.foldl (fun a u => a ++ u.1) #[]
        let fs := us.foldl (fun a u => a ++ u.2) #[]
        acc := acc.push { decl := toString (ctx.parentDecl?.getD .anonymous), kind := toString ti.stx.getKind, src := String.Pos.Raw.extract src r.start r.stop, startPos := r.start.byteIdx, endPos := r.stop.byteIdx, before := b, after := a, usesLemmas := ls, usesFacts := fs }
    for c in cs do acc ← walk src ctx? c acc
    return acc

unsafe def main (args : List String) : IO Unit := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let src ← IO.FS.readFile args[0]!
  let ictx := Parser.mkInputContext src args[0]!
  let (h, ps, msgs) ← Parser.parseHeader ictx
  let (env, msgs) ← processHeader h {} msgs ictx
  let st := { Command.mkState env msgs {} with infoState.enabled := true }
  let s ← IO.processCommands ictx ps st
  let mut out := #[]
  for t in s.commandState.infoState.trees do out ← walk src none t out
  IO.println (toJson out).compress
  for m in s.commandState.messages.toList do IO.eprintln (← m.toString)
```
