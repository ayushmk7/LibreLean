# From a Lean file to the reader

1. [ProofExtract.lean](../ProofExtract.lean) elaborates the trusted file once. In `--rich` mode it walks the tactic information trees and checks theorem declarations in the same environment. Errors in imports or commands withhold the traces. The default mode retains the original raw array for the linear [CLI](../src/cli.ts).
2. [audit.ts](../src/audit.ts) runs the extractor with a two-minute process timeout, checks the file stayed unchanged and adds the version and source fingerprint. [rich.ts](../src/rich.ts) validates the [report](schema.md), including byte spans, parent references and printed expressions. The offline sample uses a pinned copy of the report.
3. [trace.ts](../src/trace.ts) removes syntax wrappers and known abandoned alternatives, retains unfamiliar tactics and follows Lean's tree and goal IDs. Every displayed step keeps its original raw index. A parent can include the evidence of a nested proof.
4. [checks.ts](../src/checks.ts) builds the explanations, warnings and fold decisions. [source.ts](../src/source.ts) maps UTF-8 ranges to whole lines using their original file numbers. A tactic beginning on a line takes precedence over an enclosing block. When tactics start on the same line, choose the individual step from the list.
5. [reader.ts](../src/reader.ts) embeds the report, markup, CSS and [browser code](../reader/reader.js) in one offline page. Text from Lean is escaped in the data block and rendered with text nodes. The browser never runs Lean.

## Mathematical safety checks

| Design check | What runs | How to inspect it |
| --- | --- | --- |
| 1 · Reasons | Match named reasons to the recorded lemma list or the local fact name and ID. | In `exists_prime_gt`, raw 129 uses `hp` and `h4`. The nested `omega` at 134 uses `h4`. The link leads to 123. |
| 2 · Trace | A formula must come from the current before or after state. A foreign expression stops the build. | [Tampering tests](../test/safety.test.ts) |
| 3 · Translate back | [symbols.ts](../src/symbols.ts) parses the rendered notation using an independent operator table and compares the explicit tree. Ambiguity, unsupported notation or a mismatch restores Lean's printed text. | [Symbol mutation tests](../test/symbols.test.ts) |
| 4 · Human review | Reviewer and date start blank beside the [general](../src/templates.ts) and [injectivity](../src/explain.ts) templates. | A Lean reader must still review examples and record a name and date. Coverage counts matches only. |
| 5–7 · Outline | [folds.ts](../src/folds.ts) preserves every step. It protects case openings, contradictions, witnesses, gaps, fallbacks, `have` steps and reused facts. Visible consumers name folded facts and link back. | Try `foldedDependency` in [Safety.lean](../test/fixtures/Safety.lean). |
| 8 · Unused hypotheses | Inspect the theorem type and proof term for unused propositional binders. | `unusedHyp` leaves `h` unused. |
| 9 · Contradictions | Try `omega`, `contradiction` and `simp_all` with a heartbeat budget. Require a closed proof of False using only the ordinary axioms. Failure or timeout is inconclusive. | `impossibleHyp` assumes a natural number below zero. |
| 10 · Arithmetic | Traverse the statement and project definitions for truncated natural subtraction, natural and integer division, and denominators that could be zero. | `numericTraps` includes natural `3 / 2` and division by an unrestricted variable. |
| 11 · Assumptions | Collect transitive axioms. Expose direct and inherited `sorryAx` and flag axioms beyond `propext`, `Classical.choice` and `Quot.sound`. | Compare `admittedGap`, `inheritedGap` and `extraAxiom`. |
| 12 · Meaning | Traverse project definitions in the statement. Show their bodies and require confirmation on each selection. The pinned definitions have short English readings. Other files show Lean's type and definition. | `usesDefinition` mentions `quadruple`, which depends on `double`. |

The checks are conservative. An inconclusive search cannot establish consistency. A term proof may have no steps. A completed outer induction can have an empty final goal list before its branches appear in traversal order. In `len_app` the reader retains both branches under raw record 139.

## Why eleven records become four

The raw array starts with four entries for the enclosing proof, the `by` keyword and two sequence wrappers. Entry 4 is the complete `intro x y h` command. Entries 5–7 describe its individual parts. Retaining the complete command and the next three tactics gives the following mapping.

| Raw index | Command | Evidence |
| ---: | --- | --- |
| 4 | `intro x y h` | Adds two variables and the equality hypothesis `h`. |
| 8 | `apply hf` | Reduces `x = y` to `f x = f y`. |
| 9 | `apply hg` | Reduces that goal to `g (f x) = g (f y)`. |
| 10 | `exact h` | Uses the hypothesis from the first step to close the goal. |

Every retained step includes its original record and its zero-based index in the full array. The tests compare the evidence with the extractor output. The injectivity wording requires the exact context and direction of these transitions. The original [plan](../src/plan.ts) remains available for linear traces.
