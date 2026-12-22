# Klarone storefront

Next.js 16 App Router storefront for Klarone (TypeScript, Tailwind CSS 4, shadcn/ui).

See the repo-root `README.md` for setup, and `docs/UI_UX_SPEC.md` / `docs/TECH_SPEC.md` for design and architecture.

## Local development

```bash
cp .env.example .env.local   # fill in MEDUSA_BACKEND_URL / MEDUSA_PUBLISHABLE_KEY
pnpm --filter @klarone/shared build
pnpm dev                     # http://localhost:3000
```

- `/` — walking-skeleton home page that lists products from Medusa; renders an honest "backend not connected" state when env vars are missing or the backend is unreachable.
- `/api/health` — liveness probe (`status`, `medusaConfigured`, `timestamp`).
- Non-production environments (`NEXT_PUBLIC_SITE_ENV !== "production"`) send `robots: noindex, nofollow`.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
