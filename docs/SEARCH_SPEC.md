# SEARCH SPEC: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Search behaviour: query understanding, hybrid retrieval/ranking, filters/facets, zero-result handling, enrichment pipeline, synonyms, admin insights, evaluation |
| Source of truth | This document owns search ranking and enrichment behaviour. `DATABASE_SCHEMA.md` owns `search_*` tables; `API_SPEC.md` owns `/store/search`; `AI_SPEC.md` owns the recommender |
| Related docs | `PRD.md` (FR-005, FR-006, FR-046, SC-003), `UI_UX_SPEC.md` (§6.3), `TECH_SPEC.md` (§7.2, §7.6), `DATABASE_SCHEMA.md` (§5.2), `API_SPEC.md` (§5.1), `AI_SPEC.md` (§5.4, §6) |

## 2. Goals and principles

- **Both audiences, one engine:** a noob buyer searching "college laptop under 30k" or "light laptop for travel" and an informed buyer searching "Latitude 5420" or "RTX 3050 16GB" must both get good results.
- **Plain-language first (FR-007):** query understanding maps needs to use-case tags and implied specs; facets lead with use cases, budget, portability, and condition, with technical specs secondary.
- **Hybrid retrieval in Postgres:** `tsvector` keyword + `pg_trgm` typo tolerance + `pgvector` semantic similarity, fused with Reciprocal Rank Fusion (RRF), combined with structured filters. No separate search engine at launch.
- **No runtime LLM dependency:** query parsing uses deterministic rules, lexicons, synonyms, and embeddings — search stays fast, cheap, and works when the LLM is down. (This replaces the earlier "AI prompt parser" idea.)
- **Honest filtering:** explicit constraints (budget, RAM, brand, etc.) are never silently ignored. If nothing matches, show a helpful zero-result state with relax options.
- **Always in-stock:** storefront search shows only in-stock products by default; out-of-stock items are excluded from the search document's availability signals.
- **Trigger to revisit:** Meilisearch/Typesense only if the catalog grows beyond ~10k SKUs or instant-search UX requires it (`TECH_STACK.md`).

## 3. Query types

| Type | Examples | Handled by |
|---|---|---|
| Exact model | "Latitude 5420", "ThinkPad T14" | Keyword + exact-model boost |
| Model + spec | "Latitude 5420 16GB" | Keyword + structured filters |
| Natural-language need | "gaming laptop under 50000", "light laptop for travel" | Use-case mapping + constraints + semantic |
| Budget | "laptop under 30k", "best laptop below 1 lakh" | Budget parsing → price filter |
| Brand | "Dell i5 laptop", "HP under 40k" | Brand lexicon/filter |
| Spec | "16GB RAM 512GB SSD", "RTX 3050" | Spec parsing → typed filters |
| Vague / role | "laptop for CA articleship", "laptop for college" | Use-case mapping (business/student) |
| Misspelled | "latitute 5420", "gamin laptop" | `pg_trgm` similarity + suggestions |
| Hinglish | "sasta laptop college ke liye" | Hinglish lexicon (OD-S04) |
| Non-laptop / out-of-scope | "phone under 10k" | Zero-result state + redirect to laptops/AI |

## 4. Search document and index

One `search_document` row per product (rebuilt by the enrichment pipeline, §9):

- **Text fields:** `title`, `brand`, `model`, `search_summary`, `use_case_tags`, normalized key specs.
- **`tsv` (weighted):** A = title; B = brand + model; C = use-case tags + search summary; D = specs/other (RAM, storage, GPU, CPU, OS, ports).
- **Embedding:** vector of `title + brand + model + use_case_tags + search_summary + normalized key specs`; model and dimension pinned (OD-S01; `TECH_STACK.md` OD-T02). Query is embedded with the same model at search time.
- **Filter/sort columns:** `min_price_paise`, `in_stock`, `max_battery_health_pct`, `min_grade_rank`, `warranty_months`, `specs` JSONB (typed filters via columns or JSONB), `use_case_tags`, `category_handles`, `index_version`.
- **Staleness:** `index_version` bumped on every rebuild; cached results are keyed by version so updates appear immediately.

## 5. Query pipeline

```mermaid
flowchart LR
    Q["Query + selected facets"] --> N["Normalize + synonyms + lexicon"]
    N --> P["Parse explicit constraints"]
    P --> R["Retrieve: tsvector / pg_trgm / pgvector"]
    R --> F["Apply hard filters (structured + parsed)"]
    F --> RRF["Fuse with RRF + boosts"]
    RRF --> FAC["Facets + sort + paginate"]
    FAC --> OUT["Results + suggestions"]
    F -->|"0 results"| Z["Zero-result state: relax chips, suggestions, AI CTA"]
```

### 5.1 Normalization

- Lowercase, trim, collapse whitespace, strip most punctuation; keep model tokens (e.g., "i5-1145G7", "T14").
- Unit/abbreviation normalization: `50k` / `50,000` / `₹50000` → 50000; `1 lakh` → 100000; `16gb` → 16 GB; `512` + storage context → 512 GB; `14"` → 14 in; `1.5kg` → 1.5 kg.
- Synonym expansion from `search_synonym` (both directions where defined) + brand/model aliases.
- Hinglish terms from a curated lexicon (e.g., "sasta" → cheap/budget, "halka" → light, "college ke liye" → student; list editable by admin — OD-S04).

### 5.2 Plain-language → constraint mapping

Shared lexicon with the AI recommender (`AI_SPEC.md` §5.4):

| User phrase | Parsed intent / constraints |
|---|---|
| college, student, study | `use_case = student` |
| gaming, games, "for gaming" | `use_case = gaming` (gaming-tagged products; dedicated GPU) |
| office, business, Excel, Tally, CA articleship, accounting | `use_case = business` |
| editing, video editing, photo, design, creator, animation | `use_case = creator` |
| coding, programming, development, "for developers" | `use_case = coding` (tag; taxonomy OD-S03) |
| light, lightweight, travel, portable, "carry daily" | weight class / `weight_max_kg ≈ 1.6` boost/filter |
| battery, "full day", "long battery" | `battery_min_pct` boost/filter (agent never promises runtime hours) |
| cheap, affordable, budget, "sasta" | price ascending / budget intent |
| under/below/within ₹X, "X ke andar" | `max_price_paise = X` |
| 16GB, 512GB SSD, RTX, i5, Ryzen, 14 inch, under 1.5kg | typed spec filters |
| Dell, HP, Lenovo, Acer, Asus, MSI, Apple/MacBook | brand filter (alias-resolved) |
| Grade A, warranty, battery health | grade/warranty/battery filters |
| "best" | relevance ranking (no fake "best" label) |

- **Hard vs soft parsing:** explicit numbers, brands, specs, and use-case words become hard filters (with zero-result relax options); vague terms ("light", "good battery", "cheap") become **boosts**, not hard filters, unless the user selected the corresponding facet.

### 5.3 Retrieval channels

1. **Keyword (`tsvector`):** `websearch_to_tsquery`/`plainto_tsquery` with prefix matching on normalized terms + synonym OR-groups; ranked by `ts_rank_cd` with field weights A–D.
2. **Typo tolerance (`pg_trgm`):** `similarity()`/`word_similarity()` on `title`, `brand`, `model` (trigram GIN indexes); returns candidates above a similarity threshold (e.g., ≥ 0.3, tune) for misspelled model/brand/term queries.
3. **Semantic (`pgvector`):** cosine KNN (HNSW index) between query embedding and `search_document.embedding`; top ~50 candidates. If the query embedding call fails/times out, this channel is skipped gracefully (keyword + trigram still return results).
4. **Structured filters:** applied as SQL predicates on the candidate set (typed columns / JSONB) — price, RAM, storage, brand, GPU, screen, weight, grade, battery, warranty, use-case tags, `in_stock = true`.

### 5.4 Fusion and ranking

- **RRF:** `score = Σ w_i / (k + rank_i)` across the channels that returned the product (keyword, trigram, semantic), with `k = 60` and provisional weights (keyword 1.0, semantic 0.8, trigram 0.6 — tune via the eval set).
- **Boosts (deterministic, capped):** exact model/SKU match; use-case tag match for a parsed/selected use case; query tokens in title; in-stock (required); small freshness boost; grade/battery/warranty quality tie-breakers.
- **Sort options:** `relevance` (default), `price_asc`, `price_desc`, `newest`, `battery_desc`. When the user picks a sort, it overrides relevance ordering after filtering.
- **Dedupe:** one row per product (best matching in-stock variant).
- **No "best" or fake labels:** ranking is internal; UI only shows real badges (e.g., Best seller if truly defined by data — otherwise none).
- **Tuning:** weights/thresholds are config constants, changed only with an eval run (§12).

### 5.5 Facets

- Computed on the filtered result set before pagination (counts reflect active filters).
- **Plain-language group first:** Use case, Budget bands (e.g., under ₹25k, ₹25–40k, ₹40–60k, ₹60k+), Portability (lightweight / standard), Condition grade, Brand, Availability.
- **Technical specs group (collapsible):** RAM, storage, processor family, GPU type, screen size, weight, battery health, warranty.
- Facet values come from actual catalog data; counts shown; zero-count values hidden or disabled.

### 5.6 Pagination and URL state

- `limit` default 20 (max 100), `offset`; deep-paging cap `TBD` (OD-S09).
- Query, filters, sort, and page are reflected in the URL (`/search?q=...&brand=...&sort=...`) so results are shareable and back-button safe.
- `/search` result pages are `noindex, follow` (thin/duplicate content) — OD-S06; PLP/collection pages remain indexable and SEO-rendered.

## 6. Zero-result handling

When no product matches:

1. **Spelling suggestions** from trigram nearest terms ("Did you mean: Latitude 5420?").
2. **Relax chips:** remove one active filter at a time ("Search without 'under ₹25,000'", "Search without 'Dell'", "Include Grade B").
3. **Related suggestions:** popular searches, use-case entry points (Gaming, Student, Business, Creator), and "closest matches" if any product matches a relaxed subset (explicitly labelled).
4. **AI CTA:** "Not sure what fits? Ask Klarone AI" (opens the recommender with the query prefilled).
5. **Log** the anonymised zero-result query for admin search insights; Catalog Manager/Developer review weekly and add synonyms, tags, or inventory.

## 7. Search UI behaviour (see `UI_UX_SPEC.md` §6.3)

- **Search overlay (header):** auto-focus, 200 ms debounce, instant top-5 product rows + suggested queries, popular searches and recent searches (local) while empty, keyboard navigation (↑/↓/Enter/Esc), "See all results".
- **Results page:** query summary, facet sidebar (desktop) / filter sheet (mobile), sort, result count, product grid, load more/infinite scroll that still reaches the footer.
- **States:** skeleton cards while loading; zero-result state (§6); retry banner on error; selected filters as removable chips.
- **Mobile:** full-screen search overlay; filter sheet with "Apply" + count.

## 8. Synonyms and lexicons

- **`search_synonym`** (admin-managed): `term` + `synonyms[]`, active flag, audit of creator.
- **Seed examples (editable):**

| Term | Synonyms / expansions |
|---|---|
| gaming | gaming, dgpu, dedicated gpu, rtx, gtx |
| coding | coding, programming, development, developer |
| editing | editing, video editing, photo editing, creator, design |
| office | office, business, excel, tally, accounting |
| student | student, college, study, school |
| light | light, lightweight, portable, travel, thin |
| cheap | cheap, budget, affordable, sasta |
| brands | dell, hp, lenovo, acer, asus, msi, apple/macbook; brand abbreviations (e.g., "hp" ↔ "hewlett-packard") |
| parts | ssd, hdd, ram, gpu, processor, cpu, battery, display/screen |

- Lexicon updates apply to new queries immediately (no reindex needed); tag/spec fixes require reindexing affected products.

## 9. Enrichment and indexing pipeline (FR-006)

**Triggers:** product created/updated, variant changes (price, stock, grade, battery, warranty), CSV import apply, manual "Re-enrich", bulk reindex, synonym/tag changes (query-time only), nightly stale check.

**Job steps (Medusa worker):**
1. Load product, variants, and existing `refurb_*` profiles; respect `manual_overrides`.
2. **Normalize specs** with deterministic rules (brand, model, CPU brand/family/model, RAM GB/type, storage GB/type, GPU type/model/VRAM, screen size/resolution/refresh, weight, OS, ports) into typed columns; keep `specs_raw`.
3. **Derive use-case tags** from specs + rules (e.g., dedicated GPU → gaming; weight ≤ 1.6 kg → lightweight; RAM ≥ 16 GB → coding/creator candidates) with Catalog Manager review/override; summary generated from a template (LLM-assisted optional, reviewed — OD-S05).
4. **Build search summary** (plain-language, ≤ ~200 chars) and `tsv`.
5. **Generate embedding** via configured provider (Gemini dev; launch provider per OD-T02/OD-S01); store `embedding`, `embedding_model`.
6. **Denormalize** `min_price_paise` (lowest active in-stock variant), `in_stock`, `max_battery_health_pct`, `min_grade_rank`, `warranty_months`; upsert `search_document`; bump `index_version`.
7. **Invalidate** search cache keys and trigger storefront revalidation for the product/collection.

**Statuses:** `pending → processing → ready`, or `failed` / `needs_review`; retries with backoff; failures visible in the catalog quality dashboard (`GET /admin/catalog/quality`).

**Lightweight updates:** price/stock/grade/battery/warranty changes update denormalized columns without re-embedding; text/spec/tag changes trigger full rebuild. Manual edits are preserved on re-index unless "Regenerate" is chosen.

**Catalog quality dashboard:** missing specs/images, untagged or un-enriched products, stale index rows, failed jobs, re-enrich buttons.

## 10. Performance, caching, resilience

- **Targets:** search API p95 < ~300 ms on launch catalog size (hundreds–low thousands of SKUs); instant overlay feels immediate after the 200 ms debounce.
- **Caching (Upstash):** normalized query + filters + sort → result IDs/facets for 60–300 s, keyed by `index_version` (invalidated on reindex); query-embedding cache keyed by normalized query hash.
- **Rate limits:** 60 requests/min per IP (`API_SPEC.md` §10).
- **Resilience:** if embedding provider fails → skip semantic channel; if DB slow/timeout → retry once, then return an error state with retry banner; never block search on the AI recommender.
- **Index maintenance:** Postgres `VACUUM`/`ANALYZE` via Neon autopilot; HNSW rebuild on bulk reindex; monitor index size.

## 11. Admin: search insights and tools (FR-046)

- **`GET /admin/search/insights`:** top searches, zero-result searches, low-click searches (results shown but few clicks), click-through by query, period filter (7/30/90 days); CSV export optional.
- **Synonyms:** `GET/POST/PATCH/DELETE /admin/search/synonyms`.
- **Reindex:** `POST /admin/search/reindex` (`all`, `stale`, `product_ids[]`).
- **Catalog quality:** `GET /admin/catalog/quality`; per-product enrich/re-enrich.
- **Logging:** `search_log` stores redacted query text, normalized query, result count, clicked product ID, rotating `session_hash`; retention 90 days proposed. No PII.
- **Review cadence:** Catalog Manager/Developer review top and zero-result queries weekly; add synonyms, fix specs/tags, create eval cases, flag inventory gaps.

## 12. Evaluation and metrics

**20-query search eval (SC-003)** — `evals/search/` dataset run before launch and after ranking/enrichment/synonym changes:
- Required examples: "gaming laptop", "student laptop under 30k", exact model "Latitude 5420".
- Additional coverage: brand query, RAM/SSD spec query, use-case query ("laptop for CA articleship"), lightweight/travel query, Hinglish query, misspelling, budget edge, zero-result query (must show suggestions), and a query where the correct answer is "no match".
- **Pass criteria:** expected product(s) in top 5 for ≥ 90% of positive cases (target; tune in Phase 3); zero-result cases show suggestions/relax options; no explicit constraint is violated by top results.

**Ongoing metrics:** top-1/top-5 hit rate on eval; zero-result rate; search → PDP click-through; search → add-to-cart → purchase; p95 latency; embedding failure rate; zero-result queries awaiting action.

**Improvement loop:** weekly review of zero-result/low-click queries → add synonyms, fix catalog tags/specs, add eval cases, re-run eval, promote only if metrics hold.

## 13. Open decisions

| ID | Decision | Notes |
|---|---|---|
| OD-S01 | Embedding model/dimension and launch provider | Ties `TECH_STACK.md` OD-T02 / `DATABASE_SCHEMA.md` OD-D01 |
| OD-S02 | RRF weights, trigram thresholds, boost caps | Tune with Phase 3 eval set |
| OD-S03 | Final use-case tag taxonomy (gaming, student, business, creator, coding, lightweight…) | Must match storefront collections and AI lexicon |
| OD-S04 | Hinglish lexicon scope | Seed list reviewed by owner; expand from search logs |
| OD-S05 | Search summary generation: template vs LLM-assisted | Proposed template-first; LLM-assisted with review optional |
| OD-S06 | `noindex` for `/search` result pages | Proposed `noindex, follow`; PLP/collections indexable |
| OD-S07 | Query-embedding caching TTL and failure threshold | Phase 3 load test |
| OD-S08 | Eval target hit-rate and ownership | Proposed ≥ 90% top-5; Catalog Manager/Developer |
| OD-S09 | Deep-pagination cap | Performance guardrail; decide in Phase 3 |

## 14. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Search spec drafted: query understanding (plain-language lexicon, no runtime LLM), hybrid retrieval + RRF, facets, zero-result handling, enrichment pipeline, synonyms, insights, eval, open decisions |
