# LibreLean project handoff

## Resume here

On 26 December 2026 the interactive sample at `ac740f3` passed 45 offline tests and two live Lean checks again on macOS arm64, Node 26.13.1 and Lean 4.37.1. Both fresh extractions matched the saved JSON byte for byte. The work is committed locally. Hosted CI and Mathlib compatibility remain unverified.

From the repository root, run the commands below. The first two need only Node.js 24 or newer and npm. The last one also needs the [pinned Lean toolchain](../lean-toolchain).

```sh
npm run reader
npm test
npm run test:lean
```

Open `dist/reader.html` in a browser. Select `apply hf` and check that the highlighted hypothesis is `hf` and the goal changes from `x = y` to `f x = f y`. See [testing](testing.md) for the other interactions.

## Checkpoint 2 · Interactive sample

Completed locally on 25 December 2026. Run `npm run reader` and open `dist/reader.html`. The page pairs four English explanations with clickable Lean lines, highlights evidence and shows the full proof states.

- All 45 offline tests and both live Lean tests passed locally. Strict TypeScript checking passed.
- The standalone file worked offline in Chromium at widths from 320 to 1440 pixels. The browser check exercised selection in both directions, navigation keys, dialogs and the copy control. It made no network requests.
- The browser currently reads only the pinned `inj_comp` sample. It does not compile files or check English prose.

## Checkpoint 1 · Linear proof trace

Completed locally on 25 December 2026 with Lean 4.37.1 on macOS arm64. The [quick start](../README.md#try-the-sample) runs the four-step example.

| Check | Observed result |
| --- | --- |
| Compile | Lean accepted `Sample.lean` and `demo.lean` with warnings treated as errors. |
| Extract | The saved array contains 154 raw records across six sample theorems. Two fresh extractions matched it byte for byte. |
| Reconstruct | The 11 records for `inj_comp` produced four steps. Their raw indices are 4, 8, 9 and 10. |
| Preserve evidence | All 154 source ranges matched their UTF-8 text. Each retained record kept its full proof state, facts and lemmas. |
| Verify | All 14 offline tests and both live tests passed on Node 24.11.1 and 26.13.1. Strict TypeScript checking and `lake build` also passed locally. |

See [testing](testing.md) for reproducible checks and [architecture](architecture.md) for the four-step mapping.

## Next proof to support

The command-line reader follows linear proofs. It cannot certify a file, identify all gaps, or reconstruct the branches of `len_app`. The [schema notes](schema.md#limitations) describe which evidence the extractor currently omits.

Start with [`exists_prime_gt`](../proofs/samples/Sample.lean#L45). Its last line, `exact absurd hp.1 (by omega)`, uses both `hp` and `h4`. Only `hp` appears in the source. The existing [regression test](../test/checkpoint.test.ts) checks the raw evidence. The next milestone is to keep that evidence visible after reconstructing the nested proof.

1. Preserve the original tactic tree, local fact identities, diagnostics and gaps in a versioned extraction format. Keep the current baseline for comparison.
2. Use ancestry and goal identities to distinguish nested tactics from the next main step. Keep aggregate evidence when attribution is uncertain. A parent and child can use the same fact.
3. Extend the reader beyond the first declaration. Selecting the last step should show both facts and link `h4` to the earlier bound `p ≤ 1`. Keep `inj_comp` passing.
4. Then test the two branches of `len_app`. Its outer induction finishes with an empty goal list even though the inner records contain two cases.

## Worktree map

The eight task branches share the checkpoint. Their names describe planned responsibilities. The separate `learnlean` branch contains earlier guide work. Closing Herdr leaves the Git worktrees on disk.

| Branch | Current files or responsibility | Next dependency |
| --- | --- | --- |
| `task/01-sample-extractor` | Sample, baseline and live extraction checks | A compatible Lake project for a Mathlib trial |
| `task/02-extractor-metadata` | Lean records and evidence | Agree the extended format with 03 |
| `task/03-clean-plan` | TypeScript validation, planning, CLI and CI | Tree and fact identities from 02 |
| `task/04-templates` | Four guarded English templates | Additional transitions from 02–03 |
| `task/05-safety-checks` | Reversed-goal and evidence tests | Diagnostics from 02 and claims from 04 |
| `task/06-theorem-tests` | Proof reconstruction and regression tests | New cases can start independently |
| `task/07-reader-views` | Offline reader, source mapping and proof states | Checked steps and warnings from 03–05 |
| `task/08-exports-docs` | Documentation and planned export formats | Shared display rules from 05 and 07 |

To resume in Herdr, launch `herdr` from the repository root. Inside the session, check which workspaces are already open. Use the existing branch for any missing workspace. For example, to resume the extractor work, run the last command only if task 02 is absent.

```sh
git worktree list
herdr workspace list
herdr worktree open --cwd "$PWD" --branch task/02-extractor-metadata
```

The [architecture](architecture.md) and [schema](schema.md) describe the running code. The [design](lean-proof-reader.md) includes future work.
