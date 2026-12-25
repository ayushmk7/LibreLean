# Test the first checkpoint

Run commands from the repository root. Node.js 24 or newer runs the TypeScript directly. There are no npm dependencies.

## Saved proof states

```sh
npm test
npm run sample
```

The [checkpoint tests](../test/checkpoint.test.ts) read the saved JSON and source. They check the four-step proof, goal continuity, original facts and source spans, repeatability and rejection of bad inputs. They also check that Lean recorded both `hp` and `h4` for the last `exact` in `exists_prime_gt`, even though the source only names `hp`.

## Fresh Lean output

Install the toolchain in [lean-toolchain](../lean-toolchain) and make `lean` available on your PATH. Only compile files you trust. Lean can run code while loading them.

```sh
npm run test:lean
```

The [live tests](../test/extraction.test.ts) check both sample files with warnings treated as errors. They extract `Sample.lean` twice, comparing each run byte for byte with the saved baseline. The GitHub workflow runs both test commands.

## Investigate a baseline difference

Check `lean --version` first. Use a separate output file so the original baseline survives an unsuccessful run.

```sh
lean --run ProofExtract.lean proofs/samples/Sample.lean > steps.json
node src/cli.ts steps.json proofs/samples/Sample.lean inj_comp
cmp proofs/samples/Sample.baseline.json steps.json
```

Inspect Lean's diagnostics, then compare the changed goals, tactic kinds, byte positions and fact lists. Only replace the baseline after reviewing an intentional change to the source, toolchain or extractor. The CLI cannot infer a proof verdict from a saved array.
