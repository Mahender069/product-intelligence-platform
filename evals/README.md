# Retrieval evaluation review

`evals/datasets/retrieval.jsonl` contains 40 `dev` and 20 `test` questions. Each row has proposed
document-level labels in `relevant`, grades (`2` highly relevant, `1` useful but incomplete), and a
`reviewed` flag.

Human review means opening the referenced documents for each question and confirming that the listed
external IDs and grades are correct. The reviewer then changes only that row's `reviewed` value to
`true`. Unanswerable rows must keep an empty `relevant` list. Do not change labels merely to improve
a score; add a correction note in the review process instead.

Until review is complete, `pnpm eval:retrieval` still writes a reproducible report, but official
retrieval metrics are `null` and the report status is `awaiting_human_review`. This prevents proposed
synthetic labels from being presented as measured product quality.
