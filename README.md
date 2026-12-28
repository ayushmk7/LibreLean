![LibreLean — A local proof reader for Lean 4](docs/librelean.svg)

<p align="center">
  <a href="understand-lean.pdf"><strong>Read the guide</strong></a>
  &nbsp; · &nbsp;
  <a href="#try-the-sample">Quick start</a>
  &nbsp; · &nbsp;
  <a href="docs/architecture.md">How it works</a>
  &nbsp; · &nbsp;
  <a href="docs/progress.md">Project handoff</a>
</p>

**LibreLean** pairs each step of a Lean 4 proof with its source, supporting facts and goals. The offline reader includes six [sample theorems](proofs/samples/Sample.lean) and can build a separate page for a trusted Lean file.

Lean checks the formal proof. The reader flags missing proofs, extra assumptions and suspicious statements. Its English explanations use fixed templates and can contain errors.

![LibreLean highlighting apply hf and the change from x = y to f x = f y](docs/reader.png)

## Try the sample

From the repository root with Node.js 24 or newer, build the interactive sample. The saved trace works offline without installing packages or Lean.

```sh
npm run reader
```

Open `dist/reader.html` in your browser. On macOS, run `open dist/reader.html`. You can move this one file anywhere and open it without a server. Git ignores `dist/`, so run the build again after cloning. Edit the [reader sources](reader/) to change the page. The build and tests overwrite the generated HTML.

Choose a theorem and select a step or a Lean source line. Use **←** and **→** to move between steps. **Full context** shows the hypotheses and goals. The status button explains the checks. **Outline** groups supporting steps behind a count. Expand any group or switch back to **Full**.

Start with `inj_comp`. Then choose `exists_prime_gt`, read the definition of `IsPrime` and tick **This is what I expected**. Step 11 uses both `hp` and `h4` even though only `hp` appears on that line. Click `h4` to return to step 9, where the proof established `p ≤ 1`. In `len_app`, follow the separate `nil` and `cons` cases.

For a terminal summary and the offline tests, run the following commands.

```sh
npm run sample
npm test
```

Lean recorded 11 entries for `inj_comp`. The reader keeps four tactics and their evidence, grouping the parts of `intro` and skipping parser wrappers.

| Tactic | Fact used | Goal after the step |
| --- | --- | --- |
| `intro x y h` | Introduces `x`, `y` and `h` | `x = y` |
| `apply hf` | `hf` | `f x = f y` |
| `apply hg` | `hg` | `g (f x) = g (f y)` |
| `exact h` | `h` | No goals left |

## How to read a step

Suppose the goal is `x = y` and `hf` says that the function `f` is injective. Here is a hand-written reading of the second step.

```lean
apply hf
```

> By the injectivity of *f*, it suffices to show that *f(x) = f(y)*.

The explanation comes from three pieces of information that Lean records.

| Goal before | Fact used | Goal after |
| :--- | :--- | :--- |
| `x = y` | `hf : ∀ x y, f x = f y → x = y` | `f x = f y` |

## Run the extractor

With [Lean and Lake](https://lean-lang.org/install/) installed, run the live checks. The project pins Lean 4.37.1.

```sh
npm run test:lean
```

To inspect a fresh JSON plan, check the source, run the [extractor](ProofExtract.lean), then pass the result and the same source to the reader.

```sh
lean -DwarningAsError=true proofs/samples/Sample.lean &&
  lean --run ProofExtract.lean proofs/samples/Sample.lean > steps.json &&
  node src/cli.ts steps.json proofs/samples/Sample.lean inj_comp
```

Each plan step keeps its `rawIndex` into `steps.json`. Inspect `before`, `usesFacts` and `after` to reproduce the table. Always check Lean's diagnostics. The extractor can emit JSON even when a proof fails.

### Use your own proof

Only process files you trust. Lean can execute project code during elaboration. From the LibreLean root, run the following with a file whose imports resolve in your Lean environment.

```sh
npm run reader -- test/fixtures/Safety.lean
npm run --silent audit -- test/fixtures/Safety.lean > dist/audit.json
```

Open `dist/analysis.html`. Each custom build replaces this file. The offline sample stays in `dist/reader.html`. The audit command emits the [version 2 report](docs/schema.md#reader-audit-version-2). The fixture demonstrates all five statement checks, including a theorem that depends on `sorry`. Try `test/fixtures/Invalid.lean` to see a diagnostic page and a nonzero exit. A Lean error withholds every proof in the file.

For the original raw array in another Lake environment, put `ProofExtract.lean` in your Lake project and run these commands from that project’s root.

```sh
lake env lean -DwarningAsError=true MyProof.lean &&
  lake env lean --run ProofExtract.lean MyProof.lean > steps.json
```

You can inspect the raw records for any declaration with recorded tactics. The original `src/cli.ts` planner only handles linear traces. It rejects branching, overlapping and discontinuous steps.

For a linear proof, return to the LibreLean root and supply the JSON, the exact source used for extraction and the declaration name from the `decl` field. Replace the example paths and name below.

```sh
node src/cli.ts /path/to/project/steps.json /path/to/project/MyProof.lean MyNamespace.myTheorem
```

The result is a JSON plan. This command leaves the browser sample unchanged. See [testing and troubleshooting](docs/testing.md) if a source range fails validation or the proof has no tactic records.

## Scope

The stepper supports nested proofs, cases, dependency links, and **Full** and **Outline** views. A fallback preserves the source and proof states for an unrecognised tactic. The [design](docs/lean-proof-reader.md) also describes future written proofs, slides, exports and a larger test corpus.

The automated [safety checks](docs/architecture.md#mathematical-safety-checks) cannot decide whether a statement captures the intended mathematics. Human template review and measurement of English accuracy are pending.

[Architecture](docs/architecture.md) · [JSON schema](docs/schema.md) · [Testing](docs/testing.md) · [Progress and limits](docs/progress.md) · [Illustrated guide](understand-lean.pdf)
