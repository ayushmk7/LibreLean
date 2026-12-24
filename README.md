![LibreLean — A local proof reader for Lean 4](docs/librelean.svg)

<p align="center">
  <a href="understand-lean.pdf"><strong>Read the guide</strong></a>
  &nbsp; · &nbsp;
  <a href="proofs/samples/demo.lean">√2 proof</a>
  &nbsp; · &nbsp;
  <a href="docs/lean-proof-reader.md">Project plan</a>
</p>

**LibreLean** is a planned offline proof reader for Lean 4. It will explain proofs in plain English and link each sentence to the Lean code behind it.

### Check the √2 proof locally

With [Lean and Lake](https://lean-lang.org/install/) installed, run from the repository root.

```sh
lake build
lake env lean proofs/samples/demo.lean
```
