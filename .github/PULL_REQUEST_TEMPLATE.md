## What changed

<!-- One or two lines: what and why. Link the owning doc / FR / issue. -->

## Phase / scope

<!-- e.g. Phase 1 — foundation; Phase 2 — catalog & browse -->

## Checklist

- [ ] Owning doc(s) updated if behaviour, data, API, permission, or stack changed (`docs/DOCUMENT_REGISTRY.md`)
- [ ] `docs/STATE.md` and `docs/CHANGELOG.md` updated
- [ ] Lint, typecheck, and tests pass locally (`pnpm lint && pnpm typecheck && pnpm test`)
- [ ] No secrets, keys, or customer PII committed
- [ ] New env vars added to the relevant `.env.example` and deployment env
- [ ] Admin mutations: RBAC permission + `audit_log` write
- [ ] Public routes: rate limits; webhooks: raw-body signature verification
- [ ] Verified on staging before promotion (staging-first; no direct production changes)
- [ ] AI changes: eval comparison attached / gate still passing (`docs/AI_SPEC.md` §12)
