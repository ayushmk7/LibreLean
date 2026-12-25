# From a Lean file to four steps

The first checkpoint follows `inj_comp` in [Sample.lean](../proofs/samples/Sample.lean). It stops at a linear proof plan.

1. **Check the source.** Run the pinned Lean compiler on the trusted file with warnings treated as errors. A separate compilation matters because the extractor can finish even when Lean reports an error.
2. **Extract records.** [ProofExtract.lean](../ProofExtract.lean) walks Lean's information trees. For each tactic with a source range it records the goals before and after, the source text, and facts and lemmas found in the assigned proof term. The [baseline](../proofs/samples/Sample.baseline.json) lets the rest of the pipeline run without Lean.
3. **Validate the input.** [schema.ts](../src/schema.ts) checks the JSON fields and compares each recorded source fragment with the corresponding UTF-8 bytes of the supplied file. See the [field reference](schema.md).
4. **Build the plan.** [plan.ts](../src/plan.ts) selects the declaration, removes syntax wrappers and checks that the goal states form a single chain. [cli.ts](../src/cli.ts) exposes this plan to the terminal.

## Why eleven records become four

The raw array starts with four entries for the enclosing proof, the `by` keyword and two sequence wrappers. Entry 4 is the complete `intro x y h` command. Entries 5–7 describe its individual parts. Retaining the complete command and the next three tactics gives the following mapping.

| Raw index | Command | Evidence |
| ---: | --- | --- |
| 4 | `intro x y h` | Adds two variables and the equality hypothesis `h`. |
| 8 | `apply hf` | Reduces `x = y` to `f x = f y`. |
| 9 | `apply hg` | Reduces that goal to `g (f x) = g (f y)`. |
| 10 | `exact h` | Uses the hypothesis from the first step to close the goal. |

Every retained step includes its original record and its zero-based index in the full array. The tests compare the evidence with the extractor output. Branches, nested proofs and the English wording rules in the [design](lean-proof-reader.md) are outside this checkpoint.
