# LibreLean

LibreLean is a [planned local proof reader](docs/lean-proof-reader.md) for Lean 4.

- [`data/`](data/) is reserved for artificial datasets we generate.
- [`proofs/`](proofs/) holds the original Lean proofs, grouped by source. Local examples go in [`proofs/samples/`](proofs/samples/).
- [`test/`](test/) contains the sample Lake project.

The [demo proof](proofs/samples/demo.lean) shows that coprime natural numbers `a` and `b` cannot satisfy `a² = 2b²`.

Run these commands from the repository root to build the sample project and check the proof.

```sh
lake build
lake env lean proofs/samples/demo.lean
```
