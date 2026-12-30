# Synthetic data (ProjectFlow)

Generator in `data/generator`, deterministic from `SEED`. Text comes from templates with many
paraphrases. Optional LLM-written variety is generated once and committed.

## Volume
| Data | Demo | Load test |
|---|---|---|
| customers | 200 | 2,000 |
| tickets | 1,500 | 8,000 |
| feedback | 500 | 2,000 |
| docs, releases, decisions | about 40 | about 40 |

## Planted stories (ground truth)
1. A September 2026 notifications release, followed by more delivery failures.
2. Enterprise customers mostly report alert overload; small ones report missing alerts.
3. Payment complaints differ clearly between September and October.
4. Bulk export postponed because of a queue capacity constraint, with a later note on that capacity.
5. Error code ERR_NOTIFICATION_402 appears in a few tickets.
6. Custom notification rules were postponed.

## Noise
Typos, near duplicates, vague tickets, missing modules (about 20%), off-topic items,
contradicting feedback, and two tickets carrying prompt injection text.

The generator writes `ground_truth.json` (true module, story id, counts). The application never
reads it; only evals do. No real personal data anywhere.
