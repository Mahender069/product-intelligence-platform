# Product requirements

## Problem
Customer evidence is scattered across tickets, reviews, PRDs, release notes and old decisions.
A product manager cannot read it all, so prioritisation relies on memory and whoever is loudest.

## Users
| Role | Can |
|---|---|
| admin | Manage members, import data, everything below |
| pm | Import data, ask questions, run enrichment/clustering and manage cluster labels/members, see restricted documents |
| viewer | Ask questions and read non-restricted documents, clusters and reports |

## Core questions the product must answer
1. Why are customers unhappy with notifications, and what should we prioritise?
2. How many payment complaints in October compared with September?
3. Which segment reports the most issues?
4. What changed after the latest release?
5. Why was bulk export postponed, and does that reason still hold?
6. What does ERR_NOTIFICATION_402 relate to?

## In scope (v1): five sources
1. Support tickets
2. Product feedback (feature requests, reviews, interview notes)
3. Product docs (PRDs, specs, technical docs)
4. Release notes
5. Decision records (decisions, roadmap items, meeting notes)

Plus a customers file that supplies segments. File import only (CSV, JSON, Markdown, PDF).

## Out of scope (v1)
Jira, Linear, Zendesk, Intercom, Notion and Slack connectors. Fine-tuning. Billing. SSO.
Autonomous agents that change external systems. Non-English content.

## Success criteria
Targets are goals to measure, not claims.
| Area | Target |
|---|---|
| Recall@10 (test split) | >= 0.85 |
| Citation correctness | >= 0.90 |
| Unanswerable questions refused | >= 0.90 |
| Count questions match ground truth | 100% |
| Search p95, local, 10k documents | < 1.5 s |
| Ingest 10k tickets | no lost or duplicated records |
