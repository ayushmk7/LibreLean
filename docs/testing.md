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
5. Select `exists_prime_gt`. The proof stays hidden until you confirm the definition. Choose step 11 and click the fact `h4`. Step 9 should become active. Switch to Outline, expand a count and return to Full.
6. Select `len_app`. Confirm the two definitions. Check that clicking `rw [ih]` selects the rewrite in the `cons` case. The `nil` case should remain accessible.

If the reader reports a changed sample, run the live checks below. Review the changed proof, templates and trace before updating the audit fingerprint in [reader.ts](../src/reader.ts).

## Fresh Lean output

Install the toolchain in [lean-toolchain](../lean-toolchain) and make `lean` available on your PATH. Only compile files you trust. Lean can run code while loading them.

```sh
npm run test:lean
```

The [live tests](../test/extraction.test.ts) check both sample files with warnings treated as errors. They extract `Sample.lean` twice, comparing each run byte for byte with the saved baseline. They also compare a fresh audit to the pinned report, check real warning fixtures and verify the rejected file yields no proofs. The GitHub workflow runs both test commands.

### Inspect the warnings

```sh
npm run reader -- test/fixtures/Safety.lean
```

Open `dist/analysis.html`. Use the [checklist](architecture.md#mathematical-safety-checks) to inspect the individual theorems. `termOnly` has no tactic explanation. `unknownTactic` shows an uncovered step. `foldedDependency` links back to the assumption hidden in Outline.

Next run `npm run reader -- test/fixtures/Invalid.lean`. Expect exit code 1 and reopen `dist/analysis.html`. It should show the Lean type mismatch on line 7 and no proof. A failure to launch Lean or validate its output stops the build before writing a page. Always check the command's result before opening an earlier build.

### Refresh a saved audit

```sh
node src/audit.ts proofs/samples/Sample.lean > sample-new.json
cmp proofs/samples/Sample.audit.json sample-new.json
```

Inspect differences before replacing the fixture. Check source changes, declaration ranges, names, diagnostics and axiom lists. If the replacement is intentional, recompute the audit SHA-256 with `shasum -a 256`, update [reader.ts](../src/reader.ts) and rerun both test suites. Verify that the handwritten definition readings still match the definitions.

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
| The CLI reports an unsupported or discontinuous proof | Inspect the named raw record and adjacent goals. The original CLI requires a single chain. Use `npm run reader -- FILE.lean` for nested or branching tactics. |
| The extractor produced JSON for a failed proof | Run Lean separately and inspect diagnostics. A successful extractor process or an empty goal list alone cannot establish validity. |
