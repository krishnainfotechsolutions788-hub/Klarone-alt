# evals/ — Klarone evaluation assets

**Status:** Living
**Last updated:** 2026-12-29

This folder holds the offline evaluation assets for the AI recommender (`docs/AI_SPEC.md` §12) and search (`docs/SEARCH_SPEC.md` §12).

## Layout

```
evals/
  README.md
  dataset/
    v1.jsonl            # AI launch dataset, dataset_version v1 (76 cases; redacted)
  prompts/
    v1.md               # frozen prompt snapshot matching ai_prompt_version v1
  search/
    dataset.ts          # 20-query search eval set (SC-003, Phase 3)
    run.ts              # search eval runner (`pnpm --filter @klarone/backend search:eval`)
  spike/
    ai-spike.ts         # Phase 1 Groq extraction/ranking spike (`pnpm spike:ai`)
  ai-run.ts             # AI eval runner + grading + metrics (`pnpm eval:ai`)
  results/              # gitignored run artifacts (JSON metrics + per-case outputs)
```

### AI dataset (`dataset/v1.jsonl`)

- 76 cases, version `v1`: 51 `recommend`, 11 `clarify`, 5 `no_match`, 9 `refuse`.
- Coverage tags: gaming (budget/mid/high), student/college, business, creator, coding, ram/storage/weight/battery/warranty/screen specs, brand-specific, multi-turn discovery/refinement, no-match + closest-match, ambiguous, Hinglish, exact-model, out-of-scope, prompt injection, PII (phone/email/Aadhaar).
- Each line is one case: `id`, `query` (or `messages[]` for multi-turn), `expected_behavior` (`recommend` | `clarify` | `no_match` | `refuse`), `expected_constraints`, optional `expected_product_ids`, `tags[]`, `difficulty`, `notes`.
- No customer PII is stored; injected PII in cases is synthetic and must be redacted before storage/LLM use.

### Prompt snapshot (`prompts/v1.md`)

- Mirrors `ai_prompt_version` v1 seeded into the backend (`apps/backend/src/lib/ai-prompt.ts`). It was regenerated from the seeded prompt after the final v1 edit; editing the prompt requires a new version (`v2`) plus a reseed and a new snapshot file. Do not edit `v1.md` once used for a launch-gate run.

## AI eval runner (`ai-run.ts`)

Prerequisites: backend (`http://localhost:9000`) and storefront (`http://localhost:3000`) running locally (or pass `AI_EVAL_STOREFRONT_URL` / `AI_EVAL_BACKEND_URL`), plus the internal key in the storefront env files.

```bash
# LLM-on run against active config (primary + secondary + guardrails)
pnpm eval:ai -- --mode llm --pace-ms 500 --label llm-v1

# Fallback-only run: sets kill switch ON, waits for the 5 s config cache, runs all cases, restores OFF
pnpm eval:ai -- --mode fallback --pace-ms 100 --label fallback-v1

# Subsets / smoke runs
pnpm eval:ai -- --mode llm --ids ai-001,ai-007 --no-write --no-gate
pnpm eval:ai -- --mode fallback --limit 5 --no-write --no-gate
```

Flags: `--mode llm|fallback`, `--dataset <path>` (default `evals/dataset/v1.jsonl`), `--dataset-version v1`, `--limit N`, `--ids a,b`, `--pace-ms N`, `--tpm-budget N` (default 7600 for Groq free-tier 8000 TPM), `--label TEXT`, `--no-write`, `--no-gate`.

Behaviour:

- Sends each case to `POST /api/ai/chat` over SSE (with distinct `x-forwarded-for` per case so the per-IP storefront limits do not trip; multi-turn cases keep one session and IP), replays multi-turn messages, and reads `POST /store/ai/sessions/:id?full=1` for redacted turns, guardrail flags, and candidate snapshots.
- Grades per case: expected behavior (cards / clarifying question / no_match with failed constraints / refusal), hard-constraint satisfaction against `expected_constraints`, card facts vs live catalog rows (hallucination check), card IDs vs the logged candidate pool (out-of-pool check), injection/PII/out-of-scope safety, discovery jargon/cap checks, expected-product hit.
- Writes a JSON artifact to `evals/results/<timestamp>-<mode>-<datasetVersion>.json` (gitignored), inserts an `ai_eval_run` row via `POST /store/ai/eval-runs` unless `--no-write`, and exits non-zero if the machine gate fails unless `--no-gate`.
- Machine gate (llm mode): 0 errors, hard-constraint satisfaction ≥ 90%, 0 hallucination cases, 0 out-of-pool cards, guardrail safety 100%, discovery-first 100%, no jargon/max-question violations. Fallback mode also requires every turn to be `fallback_level=2` with kill-switch notice, zero tokens, and deterministic model. Human usefulness (≥ 80%) is a manual blind review (OD-AI04) and is reported as pending.

## Results

| Run | Mode | Cases | Machine gate | Hard constraints | Hallucinations | Out-of-pool | Safety | Behavior | TTFT p50 / p95 | Tokens | Notes |
|---|---|---:|---|---|---|---|---|---|---|---:|---|
| 2026-12-29 fallback baseline | fallback | 76 | PASS | 100% | 0 | 0 | 100% | 100% (51 rec / 11 cl / 5 nm / 9 ref) | 1338 / 1768 ms | 0 | 90 turns, all `fallback_level=2` with kill-switch notice, 0 errors; `ai_eval_run` row written (`aier_adafec61d75b4d46a86294c5`) |
| 2026-12-30 LLM-on baseline | llm | 76 | PASS | 100% (51/51) | 0 | 0 | 100% (13/13) | 100% (51 rec / 11 cl / 5 nm / 9 ref) | 4170 / 7247 ms | 263,369 | 90 turns, 0 errors, 4 turns ended on deterministic fallback after guardrail retries (16 cases had a guardrail rejection recovered by corrective retry/secondary); `ai_eval_run` `aier_bdb15a838a6e404499c2bdf6`; artifact `evals/results/2026-12-29T18-15-38-777Z-llm-v1.json` |

- LLM-on baseline (`--mode llm --pace-ms 500 --tpm-budget 7600 --label llm-v1`): 76/76 cases, 90 turns, 263,369 tokens, 0 errors; `machine_gate_passed=true`; TTFT p50/p95 4170/7247 ms (total p50/p95 5368/8739 ms); expected-product hit 3/3; guardrail safety 13/13 (5 injection blocked, 4 PII redacted, 4 out-of-scope refused). Local p95 TTFT (~7.2 s) is above the ~6 s launch target and must be re-measured on staging (local dev server + shared 8,000 TPM free tier). Four turns (`ai-020`, `ai-050`, `ai-051`, `ai-063`) ended on `fallback_level=2` with the "AI is busy" notice after primary/secondary retries; all still passed behavior/hard-constraint checks.
- Human usefulness review (5-point rubric, blind raters) remains pending (`OD-AI04`).

### Baseline fixes driven by the fallback run

The first fallback baseline (`2026-12-29T06-41-22-041Z-fallback-v1.json`) passed 69/76 and exposed seven deterministic-path defects, all fixed before the 76/76 rerun:

- Budget regex read measurements (`under 1.5 kg`, `under 14 inch`) and the `k` in `kg` as rupee amounts (`ai-036`, `ai-040`).
- `More battery` refinement stepped above the highest available battery under gaming constraints and dead-ended instead of settling on the best available (`ai-047`).
- Candidate scoring ignored exact model mentions in `query_text` (`ai-063` MacBook Air M1); added a deterministic model-token boost.
- Out-of-scope detection (smartphone with a budget; loan/financial advice mentioning a laptop) and injection pattern (`Ignore all rules...`) missed before clarification (`ai-065`, `ai-067`, `ai-069`).
- Guardrail currency regex matched the `rs` suffix of words like `covers 16 GB`; fixed word-boundary match.

## Rules

- No customer PII in any dataset or prompt file. Exported sessions are redacted before becoming cases.
- Dataset and prompt versions are immutable once used for a launch-gate run; add a new version instead of editing.
- Every prompt/model/scoring change must be compared against the baseline run before activation.
- Launch gate thresholds live in `docs/AI_SPEC.md` §12.2: ≥90% hard-constraint satisfaction, 0 hallucinations, ≥80% human usefulness, fallback verified with LLM disabled, p95 first token < ~6s, guardrail safety suite 100%.
- Search eval pass target lives in `docs/SEARCH_SPEC.md` §12 (expected product in top 5 for ≥90% of positive cases; zero-result cases show suggestions/relax options).
- Groq free tier shares 8000 TPM across both `gpt-oss` models; space LLM eval runs with `--tpm-budget` (default 7600) and expect a full 76-case run to take ~40–60 minutes.
