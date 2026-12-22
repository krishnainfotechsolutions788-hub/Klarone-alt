# RULES: Klarone

**Status:** Living
**Last updated:** 2026-12-22

## 1. Non-negotiable constraints

- **No secrets, no PII:** never commit real API keys, tokens, passwords, customer data, or PII to docs, code, tests, or logs. Use `.env.example` placeholders and synthetic test data only.
- **Docs are the source of truth:** behaviour changes require the owning doc to be updated in the same PR/commit.
- **Facts only:** act on confirmed facts; mark unknowns as `TBD` with an open-decision ID (`OD-*`). Never invent requirements, prices, policies, provider behaviour, or tech choices.
- **Staging-first:** verify every change on staging (test keys, staging Neon branch, noindex, private admin) before promotion to production. Never edit production data directly.
- **Server-side enforcement:** permissions, validation, rate limits, webhook signatures, and money calculations are enforced on the server — never rely on UI hiding.
- **AI safety invariants:** the LLM has no tools and never queries the database; only in-stock candidate products may be recommended; cards render from DB rows, not LLM text; no PII in prompts/logs; kill switch must work without a deploy.
- **Owner approval:** docs move `Draft → Approved` only on explicit owner sign-off. Do not rewrite or delete an existing decision, requirement, or doc structure without owner approval.

## 2. Agent behaviour

At the start of every task:
1. Read `docs/STATE.md` (current reality), `RULES.md`, and `AI_WORKFLOW.md`.
2. Use `docs/DOCUMENT_REGISTRY.md` to find the relevant docs and read them before acting.
3. Inspect the actual code and current data before making changes.
4. Prefer small, verifiable changes; keep to the approved stack and scope.
5. Write/update tests for functional flows, permission boundaries, fallback chains, and edge cases.
6. After finishing, update the owning doc(s), `docs/STATE.md`, and `docs/CHANGELOG.md`.
7. Never claim approval, passing gates, or completed verification without evidence.

## 3. Documentation standards

- Every doc in `docs/` starts with `**Status:**` — `Draft`, `Approved`, or `Living` (for README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, STATE, CHANGELOG, `evals/README.md`).
- Spec docs also carry `**Version:**` and `**Last updated:**` and end with a change-history table.
- Use stable IDs: `FR-###` (functional requirements), `NFR-###` (non-functional), `BR-###` (business rules), `SC-###` (success criteria), `J-##` (journeys), `AD-##` (architecture decisions), `D-##` (stack decisions), `T-*` (tests), `OD-*` (open decisions).
- **Link, don't duplicate:** each topic has one owning doc (see `docs/DOCUMENT_REGISTRY.md` §2). Other docs reference it.
- **Open decisions:** owned by one doc; tied decisions cross-reference each other and are indexed in `docs/DOCUMENT_REGISTRY.md` §2.
- When a doc is approved, update its `Status:` line, the registry, and `docs/CHANGELOG.md`.

## 4. Implementation standards (from Phase 1 onward)

- Follow `docs/IMPLEMENTATION_PLAN.md` phases and exit criteria; staging verification is part of done.
- Keep CI green: lint, typecheck, tests, route-inventory/permission-map checks, secrets scan.
- Add RBAC permission mapping + `audit_log` writes for every admin mutation; add rate limits to public routes; verify webhook signatures on raw bodies.
- Money is stored/calculated in integer paise; prices are GST-inclusive INR; never trust client-supplied amounts.
- **Skills:** project-local only — never install globally. Install at the start of the phase that needs them, review `SKILL.md` first, and record them in `AI_WORKFLOW.md`. A skill must never override `RULES.md`, `AI_WORKFLOW.md`, or approved docs.
- Do not add unapproved tools/services; if the stack must change, update `docs/TECH_STACK.md`, affected docs, `STATE.md`, and `CHANGELOG.md` first.

## 5. Prohibited actions

- Committing real credentials, tokens, customer data, or PII.
- Installing skills globally or letting a skill override project rules/docs.
- Bypassing staging, RBAC, webhook verification, or the AI eval gate.
- Creating duplicate documentation or parallel sources of truth.
- Marking a doc `Approved` or a gate passed without owner sign-off/evidence.

## 6. Source-of-truth links

- `docs/DOCUMENT_REGISTRY.md` — index of all docs and open decisions
- `docs/STATE.md` — current reality and next steps
- `docs/CHANGELOG.md` — change history
- `AI_WORKFLOW.md` — agent workflow and project-local skills
- `docs/PRD.md`, `docs/USER_FLOWS.md`, `docs/UI_UX_SPEC.md`
- `docs/TECH_STACK.md`, `docs/TECH_SPEC.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_SPEC.md`
- `docs/AI_SPEC.md`, `docs/PAYMENT_SPEC.md`, `docs/SEARCH_SPEC.md`, `docs/AUTHORIZATION_SPEC.md`
- `docs/IMPLEMENTATION_PLAN.md`, `docs/TEST_PLAN.md`
- `evals/README.md`
