# Evaluation

## Dataset (`evals/datasets/*.jsonl`)
```json
{ "id": "q001", "split": "dev", "question": "...", "route": "hybrid",
  "relevant": [ { "externalId": "TKT-1024", "grade": 2 } ],
  "expectedFacts": ["..."], "expectedRows": null, "answerable": true, "reviewed": false }
```
Labels use document ids, so re-chunking does not invalidate them. Include paraphrases, exact codes,
date and segment filters, decisions, counts, unanswerable questions and injection attempts.
Only human-reviewed rows count. Broad topics can have hundreds of relevant documents, so use narrow
questions for recall, or label them from generator tags and report them separately.

## Retrieval metrics
Recall@5 and @10, Precision@5, MRR, nDCG@10, at document level.
Compare `vector`, `text`, `hybrid`, `hybrid_rerank` on identical data.

## Answer metrics
| Metric | Method |
|---|---|
| Route accuracy | exact match |
| Numeric correctness | compare with expectedRows |
| Citation validity | ref exists (should be 100%) |
| Faithfulness, citation correctness | judge, plus human check of at least 30 samples |
| Completeness | share of expectedFacts present |
| Refusal accuracy | on unanswerable questions, and false refusals on answerable ones |

## System metrics
p50 and p95 per stage, tokens and cost per query, documents per second, job failure rate.

## Rules
- Tune thresholds on `dev` only. Run `test` when a phase closes.
- Each report records commit, models, prompt versions, config and dataset hash.
- CI runs retrieval eval and fails if Recall@10 or MRR drops more than 0.03 from the baseline.
- Never edit labels just to make a metric pass.
