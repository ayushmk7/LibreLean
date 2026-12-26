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

**LibreLean** traces how Lean 4 tactics change a proof. The offline reader walks through [`inj_comp`](proofs/samples/Sample.lean) in four steps, pairing each English explanation with its Lean source, supporting facts and goals.

The browser currently supports this one example. To inspect another proof, use the [command-line extractor](#use-your-own-proof). Lean checked the sample proof. The four English explanations are hand-written and can contain errors.

![LibreLean highlighting apply hf and the change from x = y to f x = f y](docs/reader.png)

## Try the sample

From the repository root with Node.js 24 or newer, build the interactive sample. The saved trace works offline without installing packages or Lean.

```sh
npm run reader
```

Open `dist/reader.html` in your browser. On macOS, run `open dist/reader.html`. You can move this one file anywhere and open it without a server. Git ignores `dist/`, so run the build again after cloning. Edit the [reader sources](reader/) to change the page. The build and tests overwrite the generated HTML.

Select a step or click a Lean tactic on lines 5–8. Use **←** and **→** to move through the proof. **Full context** shows all hypotheses before and after the tactic. **Checked sample** describes the Lean run and the limits of the English templates.

For a terminal summary and the offline tests, run the following commands.

```sh
npm run sample
npm test
```

Lean recorded 11 entries for this theorem. The reader keeps four tactics and their evidence, grouping the parts of `intro` and skipping parser wrappers.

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

To inspect your own proof, put `ProofExtract.lean` in your Lake project and run these commands from that project’s root. Only process files you trust, since Lean can execute code while loading them.

```sh
lake env lean -DwarningAsError=true MyProof.lean &&
  lake env lean --run ProofExtract.lean MyProof.lean > steps.json
```

You can inspect the raw records for any declaration with recorded tactics. The current planner only handles linear traces. It rejects branching, overlapping and discontinuous steps.

For a linear proof, return to the LibreLean root and supply the JSON, the exact source used for extraction and the declaration name from the `decl` field. Replace the example paths and name below.

```sh
node src/cli.ts /path/to/project/steps.json /path/to/project/MyProof.lean MyNamespace.myTheorem
```

The result is a JSON plan. This command leaves the browser sample unchanged. See [testing and troubleshooting](docs/testing.md) if a source range fails validation or the proof has no tactic records.

## Reader roadmap

The [reader design](docs/lean-proof-reader.md#2-outputs) uses the same sequence of steps for three views.

| View | What you can follow |
| :--- | :--- |
| **Written proof** | Read the argument in paragraphs and trace each sentence back to its Lean source. |
| **Stepper** | Available for `inj_comp` today. Support for additional proofs and branching is planned. |
| **Slides** | Present the proof strategy, then walk through each case or induction branch. |

**Outline** keeps the main argument visible. **Standard** includes each main step and folds supporting proofs. **Full** expands every step.

Lean supplies the facts and fixed templates supply the wording. The design keeps errors, `sorry` gaps and axioms visible, and flags steps that lack a template. No language model or network connection is required to explain a proof.

[Architecture](docs/architecture.md) · [JSON schema](docs/schema.md) · [Testing](docs/testing.md) · [Progress and limits](docs/progress.md) · [Illustrated guide](understand-lean.pdf)
