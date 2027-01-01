# Retrieval evaluation review

`evals/datasets/retrieval.jsonl` contains 40 `dev` and 20 `test` questions. Each row has
document-level labels in `relevant`, grades (`2` highly relevant, `1` useful but incomplete), and a
`reviewed` flag. All 60 rows currently have `reviewed: true`; 54 are answerable and 6 are
unanswerable with empty relevant lists.

Review means opening the referenced documents for each question and confirming that the listed
external IDs and grades are correct. The reviewer changes only that row's `reviewed` value to
`true`. Unanswerable rows must keep an empty `relevant` list. Do not change labels merely to improve
a score; add a correction note in the review process instead.

`pnpm eval:retrieval` scores rows with `reviewed: true`, `answerable !== false`, and at least one
relevant document. `pnpm eval:retrieval:check` compares the generated report with
`evals/baselines/retrieval.json`. Because 54 rows are answerable (39 dev and 15 test), see
`docs/EVALUATION.md` for the exact metric tables,
reproducibility caveat (deterministic-768 query vectors versus `nomic-embed-text` stored chunks), and
regression gate behaviour. The report is gitignored; produce it locally before running the gate.

The label provenance for this synthetic dataset is not an independent human-annotation study. Treat
the metrics as reproducible baseline evidence and record any labelling limitation alongside them.
