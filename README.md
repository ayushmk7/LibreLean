![LibreLean — A local proof reader for Lean 4](docs/librelean.svg)

<p align="center">
  <a href="understand-lean.pdf"><strong>Read the guide</strong></a>
  &nbsp; · &nbsp;
  <a href="#run-the-extractor">Quick start</a>
  &nbsp; · &nbsp;
  <a href="docs/lean-proof-reader.md">How it works</a>
</p>

**LibreLean** is an offline proof reader for Lean 4. It traces how each tactic changes the proof, which facts it uses, and what remains to prove.

## From Lean to plain English

Suppose the goal is `x = y` and `hf` says that the function `f` is injective. What does this line accomplish?

```lean
apply hf
```

> By the injectivity of *f*, it suffices to show that *f(x) = f(y)*.

The explanation comes from three pieces of information that Lean records.

| Goal before | Fact used | Goal after |
| :--- | :--- | :--- |
| `x = y` | `hf : ∀ x y, f x = f y → x = y` | `f x = f y` |

## Run the extractor

The command-line extractor runs locally and saves proof states as JSON. The [browser interface](docs/lean-proof-reader.md#interface) is documented separately and isn’t bundled yet.

Install [Lean and Lake](https://lean-lang.org/install/), then clone the repository. The project pins Lean 4.37.1.

```sh
git clone https://github.com/ayushmk7/LibreLean.git
cd LibreLean
```

Save the two Lean code blocks from the technical guide at these paths.

| Source | Save as |
| --- | --- |
| [Sample theorems](docs/lean-proof-reader.md#appendix-a-sample-file) | `proofs/samples/Sample.lean` |
| [Extractor](docs/lean-proof-reader.md#appendix-b-working-extractor) | `ProofExtract.lean` |

Check the sample and extract its proof states.

```sh
lean proofs/samples/Sample.lean
lean --run ProofExtract.lean proofs/samples/Sample.lean > steps.json
```

In `steps.json`, find the record whose `src` is `apply hf`. Its `before`, `usesFacts` and `after` fields match the example above. Check the terminal for errors and warnings, since the extractor can produce JSON even when a proof fails.

### Use your own proof

To inspect your own proof, put `ProofExtract.lean` in your Lake project and run the command from that project’s root. Only process files you trust, since Lean can execute code while loading them.

```sh
lake env lean --run ProofExtract.lean MyProof.lean > steps.json
```

## Reading a proof

The [reader design](docs/lean-proof-reader.md#2-outputs) uses the same sequence of steps for three views.

| View | What you can follow |
| :--- | :--- |
| **Written proof** | Read the argument in paragraphs and trace each sentence back to its Lean source. |
| **Stepper** | Move through tactics one at a time to see which facts appeared and which goals remain. |
| **Slides** | Present the proof strategy, then walk through each case or induction branch. |

**Outline** keeps the main argument visible. **Standard** includes each main step and folds supporting proofs. **Full** expands every step.

Lean supplies the facts and fixed templates supply the wording. The design keeps errors, `sorry` gaps and axioms visible, and flags steps that lack a template. No language model or network connection is required to explain a proof.

[Read the illustrated guide](understand-lean.pdf) for the complete four-step example, from the first assumption to the final goal.
