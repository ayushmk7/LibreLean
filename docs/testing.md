# Test LibreLean

Run commands from the repository root. Node.js 24 or newer runs the TypeScript directly. There are no npm dependencies.

## Saved proof states

```sh
npm test
npm run sample
```

The [checkpoint tests](../test/checkpoint.test.ts) read the saved JSON and source. They check the four-step proof, goal continuity, original facts and source spans, repeatability and rejection of bad inputs. They also check that Lean recorded both `hp` and `h4` for the last `exact` in `exists_prime_gt`, even though the source only names `hp`.

## Interactive reader

`npm test` also runs the [template tests](../test/explain.test.ts) and [reader tests](../test/reader.test.ts). These exercise invalid transitions, missing and shadowed facts, source mapping, and byte-identical HTML builds. The tests regenerate `dist/reader.html`.

To check the interactions manually, run `npm run reader`, open `dist/reader.html` offline and try the following.

1. Select **Apply the injectivity of f**. Line 6 and the hypothesis `hf` on line 2 should light up. The goal changes from `x = y` to `f x = f y`.
2. Click `apply hg` in the source. The selected English sentence should change. Open **Full context** to see `hg` highlighted in both states.
3. Press Escape, then →. The final step uses `h`, shows no remaining goals and disables **Next step**.
4. Press Home and End to reach the first and last steps. Verify the controls and code also fit a narrow screen.

If the reader reports a changed sample, run the live checks below. Review the changed proof, templates and trace before updating the source and baseline fingerprints in [reader.ts](../src/reader.ts).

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

## Common problems

| Symptom | What to check |
| --- | --- |
| The browser opens an empty page or shows no steps | Open the generated `dist/reader.html`. The file in `reader/index.html` is a template. Rebuild with `npm run reader`. |
| Node rejects a `.ts` file | Check `node --version` in the same shell. Use Node.js 24 or newer. |
| A source range fails validation | Pass the exact source used to create the JSON. Moving a line or changing line endings can shift UTF-8 byte offsets. Extract again after edits. |
| The CLI reports no tactic steps | Check the exact `decl` value in the JSON. A term proof with no tactics can have no records. |
| The CLI reports an unsupported or discontinuous proof | Inspect the named raw record and adjacent goals. The current planner requires a single linear chain. Nested and branching proofs need the next planner version. |
| The extractor produced JSON for a failed proof | Run Lean separately and inspect diagnostics. A successful extractor process or an empty goal list alone cannot establish validity. |
