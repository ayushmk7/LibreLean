# JSON formats

Two formats exist at this checkpoint: the raw extractor output and plan version 1. The types live in [`src/schema.ts`](../src/schema.ts) and `src/plan.ts`.

## Raw steps

The extractor (Appendix B of the [spec](lean-proof-reader.md)) prints one JSON array covering the whole Lean file. It has no version field and no source hash.

| Field | Type | Meaning |
| --- | --- | --- |
| `decl` | string | Enclosing declaration, or `[anonymous]` |
| `kind` | string | Lean's internal syntax kind; may change between Lean versions |
| `src` | string | Exact source text of the record |
| `startPos`, `endPos` | integer | UTF-8 **byte** offsets into the source; the end is exclusive |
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

An empty array is valid: it means only that no records were found.

## Plan version 1

`plan(steps, decl)` in `src/plan.ts` returns:

```typescript
{
  schemaVersion: 1,
  decl: string,
  steps: (Step & { rawIndex: number })[]
}
```

`rawIndex` is the record's zero-based position in the entire raw array, not its position within the theorem. Raw fields are copied unchanged.

## Limitations

- **No verdict.** Errors and warnings go to standard error, and the extractor exits with 0 even when the file has errors. Neither a valid array nor a valid plan shows that a proof is correct.
- **No `sorry` or axiom report.**
- **No record of omissions.** Term-style proofs produce no records. Tactics without a usable source range are skipped silently.
- **No tree links.** Records are in traversal order, wrappers included, with no parent IDs.
- **Uses are aggregate.** A record's uses cover the proof term as it stood when that record finished, so wrappers and structured tactics such as `induction` include the uses of everything inside them. Uses are merged across goals and can include generated names such as `exists_prime_gt._proof_1`.
- **Facts are matched by name only.** Names can be shadowed, and there are no fact IDs.
- **Goal IDs are Lean's internal names**, such as `_uniq.67`. Compare them only within one extractor run.
- **No expression trees**, docstrings or definitions.
- **Matching text is not proof of origin.** The byte check can miss a source edit that leaves every recorded span intact.

Tree links, verdicts, axioms, gaps, stable IDs and expression trees are planned for a later checkpoint.
