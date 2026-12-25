# Checkpoint 1 · Linear proof trace

Completed locally on 25 December 2026 with Lean 4.37.1 on macOS arm64. The [quick start](../README.md#try-the-sample) runs the four-step example.

| Check | Observed result |
| --- | --- |
| Compile | Lean accepted `Sample.lean` and `demo.lean` with warnings treated as errors. |
| Extract | The saved array contains 154 raw records across six sample theorems. Two fresh extractions matched it byte for byte. |
| Reconstruct | The 11 records for `inj_comp` produced four steps. Their raw indices are 4, 8, 9 and 10. |
| Preserve evidence | All 154 source ranges matched their UTF-8 text. Each retained record kept its full proof state, facts and lemmas. |
| Verify | All 14 offline tests and both live tests passed on Node 24.11.1 and 26.13.1. Strict TypeScript checking and `lake build` also passed locally. |

See [testing](testing.md) for reproducible checks and [architecture](architecture.md) for the four-step mapping.

## Remaining work

The command-line reader follows linear proofs. It cannot certify a file, identify all gaps, or reconstruct the branches of `len_app`. The [schema notes](schema.md#limitations) describe which evidence the extractor currently omits.

The next extraction work is to preserve tree links, local fact identities and Lean diagnostics. The later checkpoints cover checked English wording, the browser reader and exports. Mathlib compatibility and the hosted CI run remain unverified.
