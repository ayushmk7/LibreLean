# LibreLean project handoff

## Resume here

On 28 December 2026 the reader passed 114 offline tests, five live Lean tests, strict TypeScript checks and `lake build` on macOS arm64 with Node 26.13.1 and Lean 4.37.1. The original raw output and the version 2 sample report matched the checked-in files byte for byte. Hosted CI and Mathlib compatibility remain unverified.

From the repository root, run the commands below. The first two need only Node.js 24 or newer and npm. The last one also needs the [pinned Lean toolchain](../lean-toolchain).

```sh
npm run reader
npm test
npm run test:lean
```

Open `dist/reader.html` in a browser. Select `apply hf` and check that the highlighted hypothesis is `hf` and the goal changes from `x = y` to `f x = f y`. See [testing](testing.md) for the other interactions.

## Checkpoint 3 · Mathematical safety checks

All six sample theorems are selectable offline. The reader retains 49 steps from 154 records. All 49 match templates. This measures sample coverage alone. The [safety checklist](architecture.md#mathematical-safety-checks) connects the implementation to each test.

- `inj_comp` still takes four steps. `exists_prime_gt` contains nine main steps and three nested ones. Its final `exact` links to `hp` and the hidden `h4`. Both branches of `len_app` remain visible in Outline.
- `npm run reader -- test/fixtures/Safety.lean` exercises all five statement checks. `Invalid.lean` withholds both the rejected theorem and its valid neighbour.
- Offline Chromium checks covered widths from 320 to 1440 pixels, navigation, definition confirmation, fact links, folds, gaps, unknown tactics and the error page. No network requests were made.
- The next work is human review of the template examples and the larger tiny-theorem suite in [stage 6](lean-proof-reader.md#7-build-order). Keep reviewer and date blank until someone has checked the English. Accuracy remains unmeasured.

## Checkpoint 2 · Interactive sample

Completed locally on 25 December 2026. Run `npm run reader` and open `dist/reader.html`. The page pairs four English explanations with clickable Lean lines, highlights evidence and shows the full proof states.

- All 45 offline tests and both live Lean tests passed locally. Strict TypeScript checking passed.
- The standalone file worked offline in Chromium at widths from 320 to 1440 pixels. The browser check exercised selection in both directions, navigation keys, dialogs and the copy control. It made no network requests.
- This checkpoint supported only the pinned `inj_comp` sample. It does not compile files or check English prose.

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

## Worktree map

The eight task branches contributed to this checkpoint. The `learnlean` worktree maintains the [illustrated guide](../understand-lean.pdf) and [LaTeX source](../understand-lean.tex).

| Branch | Contribution |
| --- | --- |
| `task/01-sample-extractor` | Lean statement and definition checks in `ProofExtract.lean` |
| `task/02-extractor-metadata` | Rich tactic records, expressions, fact IDs and diagnostics |
| `task/03-clean-plan` | Tree traversal, nested proof structure and branches |
| `task/04-templates` | Guarded wording, glossary, fallbacks and review fields |
| `task/05-safety-checks` | Outline rules and dependency links |
| `task/06-theorem-tests` | Lean examples for warnings, gaps and rejected files |
| `task/07-reader-views` | Browser navigation, warnings and definition review |
| `task/08-exports-docs` | Symbol rendering and independent translate-back tests |

To resume in Herdr, launch `herdr` from the repository root. Inside the session, check which workspaces are already open. Use the existing branch for any missing workspace. For example, to resume the extractor work, run the last command only if task 02 is absent.

```sh
git worktree list
herdr workspace list
herdr worktree open --cwd "$PWD" --branch task/02-extractor-metadata
```

The [architecture](architecture.md) and [schema](schema.md) describe the running code. The [design](lean-proof-reader.md) includes future work.
