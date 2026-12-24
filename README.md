![LibreLean — A local proof reader for Lean 4](docs/librelean.svg)

<p align="center">
  <a href="understand-lean.pdf"><strong>Read the 13-page guide</strong></a>
  &nbsp; · &nbsp;
  <a href="proofs/samples/demo.lean">Explore the proof</a>
  &nbsp; · &nbsp;
  <a href="docs/lean-proof-reader.md#appendix-b-working-extractor">Extractor source</a>
  &nbsp; · &nbsp;
  <a href="docs/lean-proof-reader.md">Project plan</a>
</p>

**LibreLean** is a planned offline reader for Lean 4 proofs. You’ll be able to click a sentence in a written proof to see the Lean code behind it, which facts it used, and what remained to prove.

## Why does `omega` finish the √2 proof?

Suppose we could write √2 as a fraction `a/b` in lowest terms. Squaring gives `a² = 2b²`, so `a` is even. Substituting `a = 2k` gives `b² = 2k²`, so `b` is even too.

The [demo proof](proofs/samples/demo.lean#L10-L21) finishes in three lines.

```lean
have hgcd : 2 ∣ Nat.gcd a b :=
  Nat.dvd_gcd ⟨k, hk⟩ hb
rw [hcop] at hgcd
omega
```

| Lean step | What changes |
| :--- | :--- |
| [`have hgcd`](proofs/samples/demo.lean#L19) | Since 2 divides both numbers, it divides their greatest common divisor. |
| [`rw [hcop]`](proofs/samples/demo.lean#L20) | In lowest terms, the greatest common divisor is 1. Now `hgcd` says **2 divides 1**. |
| [`omega`](proofs/samples/demo.lean#L21) | That’s impossible. Lean closes the proof by contradiction. |

The last line never mentions `hgcd`. Lean’s proof term reveals that `omega` used it. LibreLean aims to make that connection visible as you read.

## Check the proof locally

With [Lean and Lake](https://lean-lang.org/install/) installed, run these commands from the repository root. The [toolchain](lean-toolchain) pins Lean 4.37.1.

```sh
lake build
lake env lean proofs/samples/demo.lean
```

The first command builds the sample project. The second checks the proof directly. On success, the proof check finishes silently.

## Three ways to read a proof

The [reader design](docs/lean-proof-reader.md#2-outputs) follows the same proof in three views.

| Written proof | Slides | Stepper |
| :--- | :--- | :--- |
| Read a mathematical argument with each sentence linked to its source. | Present the strategy and follow each case on its own slide. | Move one tactic at a time and compare the goals and facts before and after. |

Lean supplies the facts. Fixed templates supply the wording, with no language model or network calls at runtime. The reader will show errors, axioms and `sorry` gaps up front. If a tactic has no template, it will show what changed and mark the step for review.

## Repository guide

| Path | Contents |
| :--- | :--- |
| [`understand-lean.pdf`](understand-lean.pdf) · [LaTeX source](understand-lean.tex) | Twelve lessons on proof states, info trees and extraction. |
| [`docs/lean-proof-reader.md`](docs/lean-proof-reader.md) | Full design, sample theorems and the Lean extractor in the appendices. |
| [`proofs/`](proofs/) | Original proofs grouped by source, including the [local examples](proofs/samples/). |
| [`data/`](data/) | Reserved for generated datasets. |
| [`test/`](test/) | The sample Lake project. |
