# evals/ — Klarone evaluation assets

**Status:** Living
**Last updated:** 2026-12-22

This folder holds the offline evaluation assets for the AI recommender (`docs/AI_SPEC.md` §12) and search (`docs/SEARCH_SPEC.md` §12).

Planned layout:

```
evals/
  README.md
  dataset/
    v1.jsonl            # approved AI launch dataset (versioned; redacted)
  prompts/
    v1.md               # prompt snapshot matching ai_prompt_version
  search/
    v1.jsonl            # 20-query search eval set (SC-003)
  ai-run.ts             # AI eval runner (calls staging/local orchestrator, computes metrics)
  search-run.ts         # search eval runner
  results/              # gitignored run artifacts (metrics JSON, per-case outputs)
```

Rules:
- No customer PII in any dataset or prompt file. Exported sessions are redacted before becoming cases.
- Dataset and prompt versions are immutable once used for a launch-gate run; add a new version instead of editing.
- Every prompt/model/scoring change must be compared against the baseline run before activation.
- Launch gate thresholds live in `docs/AI_SPEC.md` §12.2: ≥90% hard-constraint satisfaction, 0 hallucinations, ≥80% human usefulness, fallback verified with LLM disabled, p95 first token < ~6s, guardrail safety suite 100%.
- Search eval pass target lives in `docs/SEARCH_SPEC.md` §12 (expected product in top 5 for ≥90% of positive cases; zero-result cases show suggestions/relax options).

Status: placeholder created during the docs phase; datasets, prompts, and runners are built in Phase 1 (spike) / Phase 3 (search) / Phase 5 (AI).
