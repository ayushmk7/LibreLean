# JSON formats

This checkpoint uses raw extractor output and a version 1 plan. The types live in [schema.ts](../src/schema.ts) and [plan.ts](../src/plan.ts).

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

## Browser data

The generated reader embeds a JSON object with `lines` and `steps`. Each line has a one-based `number`, its `text` and a zero-based `stepIndex` or `null` for the declaration. Each step preserves the version 1 fields and adds `title`, `sentence`, `covered` and `evidence` (an array of hypotheses). Evidence comes from the new hypotheses for `intro` and the recorded local fact for `apply` and `exact`.

The sample has one tactic per line in the first declaration. The current line mapper relies on this layout. `covered` means the template matched, without implying that Lean verified the English.

## Limitations

- **No verdict.** Errors and warnings go to standard error. The extractor can exit with 0 even when the file has errors. Run Lean separately to check the proof.
- **No `sorry` or axiom report.**
- **No record of omissions.** A term-style proof without tactics produces no records. Tactics without a usable source range are skipped silently.
- **No tree links.** Records are in traversal order, wrappers included, with no parent IDs.
- **Uses are aggregate.** A record's uses cover the proof term as it stood when that record finished, so wrappers and structured tactics such as `induction` include the uses of everything inside them. Uses are merged across goals and can include generated names such as `exists_prime_gt._proof_1`.
- **Facts are matched by name only.** Names can be shadowed, and there are no fact IDs.
- **Goal IDs are Lean's internal names**, such as `_uniq.67`. Compare them only within one extractor run.
- **No expression trees**, docstrings or definitions.
- **Matching text is not proof of origin.** The byte check can miss a source edit that leaves every recorded span intact.

Tree links, verdicts, axioms, gaps, stable IDs and expression trees are planned for a later checkpoint.
