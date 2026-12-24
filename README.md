# LibreLean

This repository contains [Lean 4 examples](test/) and a [plan for a local proof reader](docs/lean-proof-reader.md). The proof reader is still in the planning stage.

The [demo proof](test/demo.lean) shows that coprime natural numbers `a` and `b` cannot satisfy `a² = 2b²`.

Run these commands from the repository root to build the sample project and check the proof.

```sh
lake build
lake env lean test/demo.lean
```
