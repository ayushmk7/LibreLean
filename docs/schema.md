# JSON formats

The original command line uses raw extractor output and a version 1 plan. The browser uses the version 2 audit below. The types live in [schema.ts](../src/schema.ts) and [plan.ts](../src/plan.ts).

## Raw steps

The extractor (Appendix B of the [spec](lean-proof-reader.md)) prints one JSON array covering the whole Lean file. It has no version field and no source hash.

| Field | Type | Meaning |
| --- | --- | --- |
| `decl` | string | Enclosing declaration, or `[anonymous]` |
| `kind` | string | Lean's internal syntax kind, which may change between Lean versions |
| `src` | string | Exact source text of the record |
| `startPos`, `endPos` | integer | UTF-8 **byte** offsets into the source with an exclusive end |
| `before`, `after` | `Goal[]` | Goals before and after the record |
| `usesLemmas` | string[] | Theorems in the proof term assigned to the `before` goals |
| `usesFacts` | string[] | Names of local propositions in that proof term |

- `Goal` is `{ id: string, tag: string, hyps: Hyp[], target: string }`. An unnamed goal has the tag `[anonymous]`.
- `Hyp` is `{ name: string, type: string, isProp: boolean }`.
- `type` and `target` are Lean's pretty-printed text. Do not parse them.

### Validation

`parseSteps(value, source)` takes parsed JSON and the source file's text. It returns the same array, unchanged, or throws an `Error` naming the bad path, such as `steps[3].kind: missing field`.

- Every field above is required and must have the right type. Unknown fields are rejected.
- Offsets must be non-negative integers, in order and within the source.
- The source bytes from `startPos` to `endPos` must decode to exactly `src`. A span that cuts a character in half is an error.

Do not slice a JavaScript string with these offsets. Slice the UTF-8 bytes and decode them.

An empty array is valid and means only that no records were found.

## Plan version 1

`plan(steps, decl)` returns the following object for a single, continuous chain of goals.

```typescript
{
  schemaVersion: 1,
  decl: string,
  steps: (Step & { rawIndex: number })[]
}
```

`rawIndex` is the record's zero-based position in the entire raw array. Raw fields are copied unchanged. For example, `steps[1].rawIndex` is 8 for `inj_comp` in the saved sample. That record contains `apply hf`.

## Reader audit version 2

`node src/audit.ts FILE.lean` prints the [Audit](../src/rich.ts) object. [Sample.audit.json](../proofs/samples/Sample.audit.json) is the offline fixture. The extractor's `--rich` mode emits the same payload before Node adds `schemaVersion: 2` and `sourceHash` (SHA-256 of the UTF-8 source).

| Field | Meaning |
| --- | --- |
| `steps` | The original raw fields plus `parentIndex` (earlier raw index or null) and `usesFactIds` parallel to `usesFacts`. The rich lemma list includes axiom references. |
| `before`, `after` | Goals add `targetExpr`. Each hypothesis adds a local `id` and `typeExpr`. Goal and local IDs are meaningful within one run only. |
| Expression | `{text}` or `{text, head, args}`. The tree has explicit arguments only. Binders, unsupported nodes and subtrees beyond the 256-node budget retain Lean text. |
| `diagnostics` | Severity, message, one-based line and zero-based column. Any error suppresses all documents. |
| `theorems` | Each entry has `decl`, printed `statement`, UTF-8 `range` with an exclusive end, `axioms`, `directSorry`, `unused`, `contradiction` (found or inconclusive), `numberTraps` and `definitions` with name, body and description. |

The validator rejects unknown fields, stale source fingerprints, malformed references, inconsistent expression text and invalid step spans. The offline builder also pins the entire audit. A hash by itself cannot establish that a report came from Lean.

## Browser data

The page contains `fileName`, `diagnostics`, `hasErrors` and `documents`. A document adds warnings, status, source lines and explained steps to a theorem. Status can be `checked`, `admitted`, `untraced` or `partial`. A checked proof can still depend on additional axioms. The reader displays those assumptions separately.

Each line carries its original number, byte start, text and a display step index or null. Each step preserves its rich record, adds `rawIndex`, nearest retained `parent` (raw index), `depth`, `branch`, `newFacts`, explanation, evidence, reasons, coverage and fold decision. A dependency's `from` is the zero-based **display index** within this theorem. The interface counts steps from one.

A structured tactic can include all facts used by its children. Term proofs and tactics without a canonical range can lack trace records. The reader only claims coverage of recovered steps.
