# UI/UX SPEC: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22
**Related docs:** `PRD.md`, `USER_FLOWS.md`, `AI_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md`

## 1. Design direction

### 1.1 Inspiration

Klarone's storefront adopts the **look, feel, and interaction style** of the Shopify theme **Pebble — "Wellina" preset** by FoxEcom:

- Theme page: https://themes.shopify.com/themes/pebble/presets/wellina
- Live demo: https://pebble-wellina.myshopify.com/

We take the **design language, section patterns, and micro-interactions**, and replace all content with Klarone's refurbished-laptop content. We do not copy Wellina's brand, copy, health/wellness claims, logos, or imagery.

### 1.2 What we adopt from Wellina

| Dimension | Wellina pattern | Klarone adaptation |
|---|---|---|
| Mood | Trust-first, editorial, calm, premium | Trust-first refurbished-laptop store: transparent condition, warranty, testing |
| Palette | Deep forest green, soft sage, fresh lime accent, warm off-white surfaces | Same palette direction, applied to Klarone brand tokens (exact hex `TBD`, see §1.4) |
| Typography | Serif display headlines with italic emphasis; clean sans body | Serif display + italic accent words for hero/section headlines; sans for UI, specs, prices |
| Imagery | Full-bleed lifestyle photography, rounded cards, product-on-soft-background | Laptop photography in natural use contexts; clean product cutouts on sage/cream surfaces |
| Homepage rhythm | Hero slider → product tabs → benefit/feature cards → proof stats → use-case sections → timeline → comparison → reviews → FAQ → newsletter | Same rhythm, content mapped to Klarone (§5) |
| Conversion patterns | Sticky header, mega menu, search overlay, slide-out cart, quick add, badges, trust badges, sticky cart on PDP | Same patterns, plus AI recommender as a first-class guided-buying path |
| Motion | Smooth sliders, hover image rollover, scroll reveals, animated counters, accordions, drawers | Same feel with documented motion tokens and reduced-motion support (§7) |

### 1.3 Content adaptation rules (non-negotiable)

- **No fabricated proof.** Testimonials, star ratings, press logos, "verified customer" badges, customer counts, and stats must be real. If real reviews do not exist at launch, hide the reviews/video-review/press sections rather than seeding fake ones.
- **Numbers must be true.** Stats such as "N-point inspection", "minimum battery health %", "warranty months", and "laptops delivered" come from actual policy/data; if undefined, show the section without numbers or hide it.
- **"Before / After" becomes "New vs Refurbished"** (price and value comparison) or a genuine refurbishment before/after with real photos — never staged medical-style claims.
- **"Shop by need"** becomes Gaming / Student / Business / Creator.
- **"Science-backed formulations"** becomes "Why Klarone refurbished" (tested hardware, graded condition, warranty-backed).
- **"Week 1 / Week 4 / Week 6+" timeline** becomes the refurbishment and ownership timeline: Sourced → Inspected & tested → Graded & priced → Delivered with warranty.
- **"Our Favorite Products" testimonials** become verified buyer reviews (real only).
- **"Unlock 10% OFF" popup** is optional and must not block first paint; it is not required for MVP.
- **Press section** is omitted unless Klarone has real press coverage.
- **Journal/blog** is post-MVP; omit from launch navigation unless content exists.
- **Region/language selector** is not needed for India-first MVP (INR/EN only).

### 1.4 Design tokens (verified from live Wellina demo)

Values below marked **observed** were read from the live demo's computed styles (`pebble-wellina.myshopify.com`). Klarone tokens are proposed as equivalents; final brand values remain `TBD` pending approval.

| Token | Observed Wellina value | Klarone usage |
|---|---|---|
| `--color-forest-950` | `#0B2A1B` (header, footer, dark sections) | Dark surfaces, footer, sticky header, primary dark buttons |
| `--color-forest-800` | `#123A26` (proposed hover) | Hover states, secondary dark surfaces |
| `--color-sage-300` | `#E9EED8` (section background) | Stats / promo section backgrounds |
| `--color-sage-200` | `#DCE7D9` | Cards, dividers, subtle surfaces |
| `--color-sage-100` | `#EEF4EA` | Icon circles, soft backgrounds |
| `--color-lime-300` | `#E3F6A4` (hero CTA, accent pills) | Primary CTA fill, accent highlights (always with dark text) |
| `--color-lime-400` | `#C6F16D` (proposed hover) | Hover/active accent |
| `--color-muted-green-500` | `#739271` (badge "Best Sellers") | Secondary badges |
| `--color-surface` | `#F0F0F0` (product cards), `#EBEBEB` (pills/inputs) | Card and input surfaces |
| `--color-white` | `#FFFFFF` | Page sections, modal panels |
| `--color-ink-900` | `#14201A` (proposed) | Body text |
| `--color-border` | `rgba(11,42,27,0.12)` | Borders |
| `--color-sale` | red pill (observed on "Sale" badge) | Sale badges |
| `--color-success` / `--color-warning` / `--color-error` | `TBD` | Status states (must meet AA contrast) |

**Typography (observed):** headings use **Instrument Serif** (serif display with true italics, e.g., "starts *in the gut.*"); body/UI uses **Geist** (clean sans). Both are available via `next/font`. Type scale: display 56–72 px desktop / 36–44 px mobile; H2 36–44 / 28–32; H3 24 / 20; body 16; small 14; caption 12. Line height 1.1–1.2 for display, 1.5–1.6 for body. Klarone may use these exact families or approved equivalents; final choice `TBD`.

**Shape & spacing (observed/proposed):** pill buttons with fully rounded ends (60 px radius) often with a dark circular arrow icon on the right; product cards radius 20 px on `#F0F0F0`; soft 1 px borders; generous whitespace; 4 px spacing base; section padding 72–96 px desktop / 48–64 px mobile; content max-width 1440 px; 12-column grid, 16 px gutters mobile, 24 px desktop.

### 1.5 Observed Wellina layout and interaction details (from live demo)

These concrete patterns were verified in the browser and should be replicated in Klarone's storefront where they fit the content:

- **Header:** starts as a floating, inset, rounded dark-forest bar over the hero (hamburger left, centered serif wordmark, search + cart right). On scroll it becomes a full-width sticky dark bar. Mobile shows hamburger, centered logo, search, cart.
- **Hero slider:** split/duotone full-bleed imagery (sage + forest tones), small uppercase eyebrow, large centered serif headline with an italic accent phrase, pill lime CTA ("Shop Now") with dark circular arrow, bottom-center slide counter (`1 / 3`) with progress line and prev/next chevrons.
- **Section overlap:** the next white section has large rounded top corners and overlaps the bottom of the hero.
- **Product tabs section:** serif heading left ("Find your supplement"), pill tabs right (active tab = light gray pill), horizontally scrolling product cards on `#F0F0F0` rounded cards with badges (red "Sale", muted-green "Best Sellers"), hover image rollover.
- **Icon feature grid:** 2×2 centered grid with pale-mint circular line-icon backgrounds, serif titles, sans captions.
- **Ticker/marquee strip:** sage background with serif category names separated by white pill "Shop" buttons; scrolls horizontally.
- **Split testimonial slider:** dark forest section; large photo left, big serif quote right, avatar + name + verified badge, bottom-left translucent product mini-card with lime "Shop" pill, slide counter + arrows.
- **Timeline:** uppercase eyebrow + serif heading; left dotted vertical timeline with dark dot markers and mint pill labels ("Week 1"), serif step titles, sans copy; images on the right; pill lime CTA below.
- **Stats band:** pale sage background with white rounded cards, huge serif numbers, sans captions, small footnote.
- **Collections with background:** full-bleed photo cards with overlay serif text (one word italic and underlined), white product card with check-bullet list and lime CTA.
- **Before/After comparison:** rounded split image with a draggable circular handle and pill labels; right side has eyebrow, serif heading, circular thumbnail selectors, title, check bullets, lime CTA.
- **Newsletter popup:** split modal (photo left, white panel right), rounded corners, serif heading, pill email input, lime pill CTA, "I'll pay full price" text link, close X.
- **Buttons:** lime pill with dark text; secondary = light-gray pill; always comfortable 44 px+ tap targets.

**Icons:** Lucide (consistent stroke). **Illustration/photography style:** natural light, real laptops, minimal props, sage/cream backdrops, consistent aspect ratios (4:3 product cards, 1:1 gallery thumbs, 16:9 heroes).

## 2. Design principles

1. **Trust before persuasion.** Every price and recommendation is paired with condition grade, battery health, warranty, and testing information.
2. **Guided buying.** The AI recommender is always one tap away; use-case entry points and comparison reduce choice overload.
3. **Calm and editorial.** Generous whitespace, one clear primary action per section, restrained motion.
4. **Mobile-first and fast.** Designed for Indian mobile traffic and mid-range devices; performance budgets are part of design, not an afterthought.
5. **Accessible by default.** Keyboard, screen reader, contrast, and reduced-motion support are requirements.
6. **Honest content.** No fake scarcity, fake reviews, or invented numbers.

## 3. Navigation and information architecture

### 3.1 Storefront header (sticky)

- **Announcement bar** (optional): warranty / delivery / COD message (real, policy-backed).
- **Left:** Logo (links home).
- **Center:** `Shop` mega menu (By use case, By brand, By grade, By price, All laptops), `AI Recommender` ("Find my laptop"), `How refurb works`, `Support`.
- **Right:** Search (opens overlay), Account, Cart (opens slide-out drawer with item count badge).
- **Behaviour:** hides on scroll down, reveals on scroll up after ~200 px; gains subtle shadow after scroll; keyboard accessible; mobile shows hamburger, logo, search, cart.

### 3.2 Mobile navigation

- Hamburger opens a full-height drawer with accordion sections (Shop, AI Recommender, How refurb works, Support, Account).
- Search is a dedicated full-screen overlay.
- Sticky bottom CTA bar on PDP (price + Add to cart / Buy now) and checkout (Place order) where appropriate.

### 3.3 Footer

- Newsletter signup (email + consent, DPDP-compliant) — optional at launch.
- Columns: Shop (use cases, brands, grades), Support (track order, returns, warranty, FAQs, contact), Company (about, how refurb works, journal if present), Policies (privacy, T&C, shipping, returns, grievance contact).
- Payment method icons (UPI, cards, netbanking, COD), social links (real only), copyright.

### 3.4 Admin navigation

- Standard Medusa admin sidebar plus custom entries: **Catalog Quality**, **Search Insights**, **AI Workspace** (Developer), **Staff & Roles** (Super Admin), **Audit Log**, **Insights**.
- Items and actions are hidden per role and enforced server-side (`AUTHORIZATION_SPEC.md`).

## 4. Screen inventory

### 4.1 Storefront

| # | Screen | Route (indicative) | Purpose |
|---|---|---|---|
| S-01 | Home | `/` | Hero, trust, discovery, AI entry, proof, use cases, FAQ |
| S-02 | Collection / PLP | `/laptops`, `/laptops/[use-case]`, `/brands/[brand]` | Filter, sort, browse, paginate/load more |
| S-03 | Search results | `/search?q=` | Hybrid search results + facets |
| S-04 | Product detail (PDP) | `/products/[slug]` | Specs, condition, warranty, gallery, add to cart |
| S-05 | Compare | `/compare` | Up to 3 laptops side by side |
| S-06 | AI Recommender | `/recommend` (and slide-over panel on other pages) | Conversational recommendation |
| S-07 | Cart drawer | overlay | Slide-out cart with quick checkout |
| S-08 | Cart page | `/cart` | Full cart, coupons, totals |
| S-09 | Checkout | `/checkout` | Address, pincode, payment method, place order |
| S-10 | Order confirmation | `/orders/[id]/confirmation` | Success state, invoice, tracking |
| S-11 | Login / Register / Forgot password | `/account/login` etc. | Email/password + Google |
| S-12 | Account overview | `/account` | Profile, addresses, recent orders |
| S-13 | Orders list / detail | `/account/orders`, `/account/orders/[id]` | History, tracking, invoice, cancel/return |
| S-14 | Addresses | `/account/addresses` | Manage addresses |
| S-15 | Return / warranty request | `/account/orders/[id]/return` | Request flow |
| S-16 | Content pages | `/how-refurb-works`, `/grading-guide`, `/warranty`, `/returns`, `/shipping`, `/faq`, `/contact`, `/about` | Trust and policies |
| S-17 | Legal pages | `/privacy`, `/terms` | Compliance |
| S-18 | 404 / error / empty states | various | Recovery |

### 4.2 Admin (custom additions on Medusa admin)

| # | Screen | Purpose |
|---|---|---|
| A-01 | Catalog list + edit (refurb fields) | Grade, battery health, warranty, testing checklist, accessories, MRP/price |
| A-02 | CSV import/export | Bulk create/update with validation report |
| A-03 | Catalog quality | Missing specs/images, untagged products, re-run enrichment |
| A-04 | Search insights | Top searches, zero-result searches, synonym management |
| A-05 | Order operations | COD confirmation, remittance reconciliation, RTO, cancellations |
| A-06 | Refunds & invoices | Refund processing, GST invoice/credit note |
| A-07 | AI Workspace | Sessions explorer, filters, session detail, eval export, eval runs, kill switch |
| A-08 | Staff & Roles | Invite, assign role, deactivate, audit log |
| A-09 | Insights | Sales, conversion, COD vs prepaid, RTO, AI attribution |

## 5. Home page section blueprint

Order and content below mirror Wellina's section rhythm with Klarone content.

| # | Section | Content | Wellina equivalent | MVP |
|---|---|---|---|---|
| 1 | Announcement bar | Warranty / delivery / COD message (real) | Promo bar | Optional |
| 2 | Sticky header + mega menu | Nav, search, AI, account, cart | Sticky header, mega menu | Yes |
| 3 | Hero slider | 2–3 slides: eyebrow ("Certified refurbished"), serif headline with italic accent ("Powerful laptops. *Second life.*"), one-line value prop, primary CTA "Shop laptops", secondary "Find my laptop with AI". Real laptop imagery | Hero slider with eyebrow + italic accent | Yes |
| 4 | Trust bar | 4 icons: Tested & graded, Warranty included, Secure payments, COD available | Trust badges | Yes |
| 5 | Product tabs | "Best sellers / New arrivals / Under ₹30k" tabs with product cards | "Find your supplement" tabs | Yes |
| 6 | AI Recommender band | "Not sure which laptop? Tell us what you need." + inline prompt chips + CTA to open AI consult. Guided-buying experience | Guided buying / quiz-like section | Yes |
| 7 | Why Klarone refurbished | 3–4 cards: tested hardware, transparent grading, warranty-backed, ready to use | "Science-backed formulations" cards | Yes |
| 8 | Shop by need | Gaming, Student, Business, Creator — scrolling layered sections (sticky media + copy on desktop; stacked cards on mobile) | "Shop by need" scrolling layers | Yes |
| 9 | Proof stats | Animated counters: minimum battery health %, inspection points, warranty months, laptops delivered (real data only) | Animated % stats | Yes (if real data) |
| 10 | Refurb timeline | 4 steps: Sourced → Inspected & tested → Graded & priced → Warranty-backed delivery | Week 1 / Week 4 / Week 6+ timeline | Yes |
| 11 | New vs Refurbished | Side-by-side price/value comparison or real before/after gallery | Before & After | Yes (honest version) |
| 12 | Spotlight products | Laptop + use-case story cards (e.g., "Built for creators") | Product spotlight with portraits | Yes |
| 13 | Reviews | Real verified-buyer quotes with avatar; carousel | "Our Favorite Products" testimonials | Only if real |
| 14 | Video reviews | Real customer video cards | Video review cards | Post-MVP |
| 15 | Press | Real press mentions only | Press quotes | Omit unless real |
| 16 | Numbered slideshow | 1. Tested hardware · 2. Graded condition · 3. Warranty backed | Centered numbered slideshow | Yes |
| 17 | FAQ accordion | Warranty, grades, COD, returns, delivery, invoices | FAQ page/section | Yes |
| 18 | Journal | Buying guides (SEO) | Wellness Journal | Post-MVP |
| 19 | Newsletter | Email capture with consent | Newsletter | Optional |
| 20 | Footer | Links, policies, payment icons | Footer | Yes |

## 6. Key screen details and components

### 6.1 Product card

- Image with **hover rollover** to a second image (crossfade), 4:3 aspect, rounded corners, lazy loaded, AVIF/WebP.
- Badges (top-left): `Grade A/B/C`, `Sale`, `New`, `Only N left` (real data only).
- Category/use-case label (small, muted), product title (max 2 lines), spec chips (CPU · RAM · GPU), condition chip (`Grade A · 92% battery`), price (INR, GST-inclusive) with MRP struck through if discounted.
- Actions: `Add to cart` (quick add, if single variant) or `Choose options`; icon-only wishlist/compare (optional).
- States: hover (lift + image rollover), focus-visible ring, loading skeleton, out-of-stock (disabled + label).

### 6.2 Product detail page

- **Gallery:** main image + thumbnails; swipe on mobile; zoom/lightbox on desktop; alt text required.
- **Buy box (sticky on desktop, sticky bottom bar on mobile):** title, grade selector/chips, battery health, warranty, price + MRP, stock status, quantity, `Add to cart`, `Buy now`, `Compare`.
- **Trust row:** tested checklist summary, warranty, returns, secure payment, COD eligibility.
- **Pincode check:** 6-digit input → serviceability + delivery estimate + COD eligibility.
- **AI CTA:** "Not sure? Ask Klarone AI about this laptop."
- **Tabs/accordions:** Specifications, Condition report (cosmetic notes, battery health, testing checklist, accessories), Warranty & returns, Shipping.
- **Related products** carousel; recently viewed (optional).

### 6.3 Search overlay and results

- Overlay opens from header: large input (auto-focus), popular searches, recent searches (local), featured products while empty.
- Instant results after 200 ms debounce: product rows with thumbnail, title, price, grade; keyboard navigation (↑/↓/Enter/Esc).
- Results page: query summary, facet sidebar (desktop) / filter sheet (mobile), sort, result count, product grid, load more/infinite scroll (respecting footer access).
- Filters are grouped by plain-language need first (Use case, Budget, Portability, Condition, Brand), with technical specs (RAM, storage, processor, GPU, screen, battery health, warranty) in an expandable "Technical specs" group; each spec has a one-line "what this means for you" explainer.
- **Zero results:** friendly message, spelling/synonym suggestions, relaxed filters, popular laptops.
- Facets show counts; selected filters appear as removable chips; URL reflects state (shareable, back-button safe).

### 6.4 AI Recommender

- **Entry:** `/recommend` page + slide-over panel + inline home band + PDP CTA. Chat persists for the session.
- **Empty state:** greeting, 3–4 plain-language example chips ("Laptop for college", "Gaming laptop under ₹50,000", "Lightweight for daily travel", "Not sure — help me choose"), short disclaimer that recommendations use current catalog data.
- **Discovery-first:** a stated budget alone does not trigger an instant recommendation. The agent first asks 1–2 short plain-language questions (hard cap 3 per session; what they'll use it for, travel/portability, battery need) with a "Skip — show best matches" chip, then recommends. It never asks the buyer to know RAM/SSD/GPU terms.
- **Requirement summary bar:** editable chips in human language (e.g., "Student", "Under ₹50,000", "Travels daily", "Prefers Dell"); technical details are shown only as secondary context and update as the agent extracts requirements.
- **Agent "thinking" states:** inline step indicator ("Understanding requirements → Searching catalog → Comparing options").
- **Recommendation cards:** rank badge (1/2/3), product image, title, key specs, price, grade + battery + warranty, **why it fits**, **trade-offs**, link to PDP, `Add to cart` (quick add), feedback thumbs up/down.
- **Refine chips:** "Cheaper", "Lighter", "More battery", "Better GPU", "Show more".
- **Fallback state:** amber notice ("AI is busy — showing matches based on your requirements") with deterministic ranked cards.
- **Error state:** retry button; never a blank chat.
- **Guardrail copy:** "Prices and availability are as listed in our catalog. Recommendations are suggestions, not guarantees."
- **Accessibility:** streaming text announced via `aria-live="polite"` (throttled), focus stays in input, Esc closes panel.

### 6.5 Cart drawer

- Slides from right (desktop ~420 px; mobile full-width sheet), backdrop blur/dim, focus trap, Esc/backdrop closes, body scroll locked.
- Line items: image, title, grade/specs summary, price, quantity stepper, remove; live subtotal, GST note, COD eligibility hint.
- Primary CTA `Checkout`; secondary `View cart`.
- **Empty state:** message + "Start with these collections/use cases" cards (Gaming, Student, Business, Creator) — mirrors Wellina's empty-cart upsell pattern.
- **Free-shipping/COD messaging:** only if real policy exists.
- Sticky cart on PDP (mobile bottom bar) opens the same drawer.

### 6.6 Checkout

- Single page, 3 blocks: Contact & address → Delivery (pincode check + estimate) → Payment.
- Address form: full name, phone (10-digit), pincode (6-digit, auto-fills state/city where possible), address lines, state, optional business GSTIN, email.
- Payment method cards: **Pay online** (UPI, cards, netbanking via Razorpay) and **Cash on Delivery** (only when eligible; fee and cap messaging shown).
- Sticky order summary (desktop right column / collapsible on mobile) with items, shipping, COD fee, total (GST-inclusive).
- Primary CTA `Place order` / `Pay securely`; loading state disables double submit; errors inline.
- Success → order confirmation page; failure → stays on checkout with clear message and retry.

### 6.7 Compare

- Up to 3 products; sticky product columns; rows: price, grade, battery health, warranty, CPU, RAM, storage, GPU, screen, weight, ports, OS, stock. Differences highlighted. Mobile: horizontal scroll with sticky label column.

### 6.8 Account

- Login/Register: email + password, `Continue with Google`, inline validation, show/hide password.
- Orders: status timeline (placed → confirmed → shipped → delivered), tracking link, invoice download, cancel/return actions when allowed.
- Return request: reason select, notes, optional photos, submit; status view.

### 6.9 Admin custom screens

- **AI Workspace:** sessions table (date, anon user, entry, outcome, model, fallback, latency, tokens, cost), filters, session detail drawer (conversation, constraints, candidates, redacted prompt, response, outcome events), `Add to eval dataset`, eval runs comparison, kill switch + provider selector with confirmation.
- **Catalog quality:** tables of missing specs/images, untagged products, re-enrich button, synonym editor.
- **Staff & Roles:** invite form (email + role), role table, deactivate, audit log viewer.
- All admin screens use Medusa UI components and remain consistent with the admin's neutral style (the Wellina look applies to the storefront; admin stays functional and clean).

## 7. Interaction and micro-interaction spec

### 7.1 Motion tokens

| Token | Value | Usage |
|---|---|---|
| `--motion-fast` | 150 ms | Hover color/opacity, button press, small fades |
| `--motion-base` | 250 ms | Image crossfade, accordion, tab underline, toasts |
| `--motion-slow` | 350–400 ms | Drawers, sheets, dialogs, section reveals |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entrances, reveals |
| `--ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Moves, drawers |
| `--ease-spring` | subtle spring (or CSS `linear()` approximation) | Add-to-cart badge, small playful feedback |

**Reduced motion:** when `prefers-reduced-motion: reduce` — remove transforms/parallax/auto-playing carousels/count-up animations; keep short opacity fades (≤150 ms) or none; never rely on motion to convey meaning. On low-end devices, avoid backdrop blur and heavy shadows.

### 7.2 Interaction catalogue

| Interaction | Trigger | Behaviour | Duration / easing | Reduced motion | Platforms |
|---|---|---|---|---|---|
| Product card hover | Pointer hover | Image crossfades to second image, card lifts 2 px with soft shadow, title underline | 250 ms ease-out | Opacity only or none | Desktop/tablet hover |
| Quick add | Click `Add to cart` on card | Button shows spinner → checkmark; cart badge bumps; cart drawer opens (configurable) | 250 ms | No bounce; instant state | All |
| Button press | Pointer/touch down | Scale to 0.98 + darken; ripple not used | 120 ms | Scale disabled | All |
| Mega menu | Hover (desktop, 100 ms intent delay) / click (touch) | Panel fades + slides down 8 px; columns with focusable links | 200 ms ease-out | Instant | Desktop + keyboard |
| Mobile nav drawer | Tap hamburger | Slides from left, backdrop fades, focus trap, scroll lock | 300 ms ease-out | Instant | Mobile/tablet |
| Search overlay | Click/tap search or `/` | Expands from header; input auto-focus; results fade in with 200 ms debounce | 200 ms | Instant | All |
| Header hide/show | Scroll | Hides on scroll down past 200 px; shows on scroll up; shadow on scroll | 200 ms | Always visible | All |
| Cart drawer | Add to cart / cart icon | Slides in from right; backdrop fades; line-item changes animate height | 300 ms ease-out | Instant | All |
| Toast | Add to cart, copy, errors | Bottom-center mobile / bottom-right desktop; auto-dismiss 4 s; swipe to dismiss | 200 ms in / 150 ms out | No slide | All |
| AI chat streaming | Send message | User bubble appears instantly; typing indicator; tokens stream; recommendation cards stagger in 80 ms apart; smooth auto-scroll unless user scrolled up | Streaming; 200 ms card reveal | No stagger; text appears | All |
| AI "thinking" steps | Before first token | Step list advances ("Understanding → Searching → Comparing") | 300 ms per step | Static text | All |
| Tabs (product tabs, PDP tabs) | Click/tap | Animated underline slides; content crossfades | 200 ms | Instant | All |
| Accordion (FAQ, specs) | Click/tap | Height animates; chevron rotates 180° | 250 ms ease-out | Instant | All |
| Hero slider | Autoplay (6 s) / swipe / arrows / dots | Crossfade or slide; pauses on hover/focus/tab hidden; keyboard arrows | 500 ms ease-in-out | No autoplay; manual only | All |
| Carousels | Swipe/drag/arrows | Scroll-snap, momentum, peek of next card; no layout shift | Native scroll | Native scroll | All |
| Scroll reveal | Section enters viewport | Fade + translateY(16 px) once; children stagger 60 ms | 400 ms ease-out | Opacity only | All |
| Animated counters | Stats section enters viewport | Count from 0 to value once (e.g., 92%) | 1200 ms ease-out | Show final value immediately | All |
| Shop-by-need layers | Scroll (desktop) | Sticky media panel crossfades as copy panels scroll past; mobile becomes stacked cards | 300 ms crossfade | Stacked cards | Desktop; mobile stacked |
| Image zoom/lightbox | Click PDP image | Lightbox fades in; pinch/zoom on touch; Esc closes | 250 ms | Instant | All |
| Compare add | Toggle on card/PDP | Badge count updates; subtle pop; toast with "View compare" | 200 ms | Instant | All |
| Form validation | Blur / submit | Inline error appears with icon + helper text; first invalid field focused on submit | 150 ms | Instant | All |
| Sticky bottom CTA | Scroll past buy box (mobile PDP/checkout) | Slides up from bottom; hides when buy box visible | 250 ms | Always visible or none | Mobile |
| Skeleton loading | Data loading | Shimmer placeholders matching final layout; no spinners for lists | 1.4 s loop | Static placeholder | All |
| Newsletter popup | Optional, after delay/exit intent | Fade + scale in; dismissible; never blocks first paint; respects consent | 250 ms | No popup or static | Desktop mostly |

### 7.3 Performance interaction rules

- Only animate `transform` and `opacity`; avoid layout-triggering animations.
- Lazy-load below-fold sections; hero LCP image preloaded with `priority`.
- Debounce search input (200 ms); abort stale requests.
- AI stream renders incrementally without re-layout jank; virtualize long session lists in admin.
- No layout shift from images (fixed aspect ratios), fonts (`size-adjust`/swap), or late banners.
- Target: INP ≤ 200 ms, CLS ≤ 0.1, LCP ≤ 2.5 s at p75 mobile.

## 8. Form validation

- Validate on blur and on submit; re-validate on change after first error.
- Errors use inline text + icon, `aria-describedby`, and an error summary at the top of long forms.
- Pincode: 6 digits, numeric, serviceability checked via API with loading state.
- Phone: 10 digits (India), optional country code.
- Email: standard format; trim whitespace.
- GSTIN (optional): 15-character format validation; label "For business invoice".
- Payment errors: map Razorpay failure codes to human messages; never expose raw gateway errors.
- Disable submit while pending; show spinner + label change.

## 9. Loading, empty, error, and success states

| Screen | Loading | Empty | Error | Success |
|---|---|---|---|---|
| Home | Section skeletons | — | Section-level retry | — |
| PLP/Search | Card grid skeletons | Suggestions + popular products | Retry banner | — |
| PDP | Skeleton gallery + buy box | — | Out-of-stock / unavailable state | Added-to-cart toast/drawer |
| AI chat | Thinking steps + typing indicator | Example prompt chips | Fallback notice + deterministic results; retry | Ranked cards |
| Cart | Line skeletons | Empty cart + use-case collections | Item unavailable notice | Updated subtotal |
| Checkout | Payment processing overlay | — | Inline payment error + retry | Order confirmation page |
| Account | List skeletons | "No orders yet" + CTA | Retry | — |
| Admin AI workspace | Table skeletons | "No sessions match filters" | Retry | Eval case added toast |

## 10. Responsive behaviour

Breakpoints (Tailwind defaults): `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536.

| Component | Mobile (<768) | Tablet (768–1023) | Desktop (≥1024) |
|---|---|---|---|
| Header | Hamburger + logo + search + cart | Hamburger + logo + search + cart | Full nav + mega menu + search + account + cart |
| Mega menu | Accordion in drawer | Accordion in drawer | Multi-column hover/click panel |
| Product grid | 2 columns | 3 columns | 3–4 columns |
| Filters | Bottom sheet via "Filters" button | Drawer | Sticky sidebar |
| PDP gallery | Swipe carousel | Carousel + thumbs | Main + thumbnails + zoom |
| Buy box | Sticky bottom bar + full-width buttons | Standard | Sticky right column |
| Compare | Horizontal scroll, sticky labels | Horizontal scroll | Full table |
| AI recommender | Full-screen page; cards stack | Slide-over/page; 1–2 columns | Page/slide-over; cards in row |
| Cart | Full-width sheet | Slide-over 420 px | Slide-over 420 px |
| Checkout | Single column, collapsible summary | Single column | Two columns with sticky summary |
| Tables (admin) | Horizontal scroll / cards | Scroll | Full table |
| Touch targets | ≥44×44 px | ≥44×44 px | ≥32 px pointer targets |

## 11. Accessibility requirements

- WCAG 2.1 AA target: contrast ≥ 4.5:1 for body text, ≥ 3:1 for large text and UI components (lime accent never used as text on cream without dark pairing).
- Visible `:focus-visible` ring (2 px, forest/lime contrast) on all interactive elements.
- Full keyboard support: header, mega menu, search, drawers, dialogs, tabs, accordions, carousels, chat.
- Modals/drawers trap focus, return focus to trigger on close, close on Esc.
- `aria-live="polite"` for cart updates, toasts, AI streaming (throttled); `role="log"` for chat.
- Semantic headings (one H1 per page), landmarks (`header`, `nav`, `main`, `footer`), labels for all inputs, alt text for images, captions/transcripts for video (when added).
- Reduced motion support (§7.1). No content flashing more than 3 times/second.
- Error messages announced and linked to fields.

## 12. Content and copy rules

- **Plain-language first:** lead with what the laptop is for (Gaming, Student/College, Business/Office, Creator, Lightweight, budget ranges) and explain specs in terms of outcomes ("16 GB RAM — smooth multitasking with many browser tabs"). Never assume the buyer knows RAM/SSD/GPU terms; technical specs stay available for informed buyers with a one-line "what this means" explainer or tooltip.
- **AI discovery language:** the agent asks about use, travel, battery need and comfort with cosmetic marks — not RAM/SSD/GPU — and always offers "Skip — show best matches".
- Voice: clear, confident, warm, specific; no hype or fake urgency.
- Headlines may use serif italic emphasis on one phrase (Wellina pattern), e.g., "Powerful laptops. *Second life.*"
- Always show INR with GST-inclusive note; show MRP vs price only when discounted.
- Condition copy must be transparent: what the grade means, battery health, what was tested, what is in the box, warranty length.
- CTAs: action verbs ("Shop laptops", "Find my laptop", "Add to cart", "Pay securely").
- Error copy: say what happened, what to do next, and preserve user input.
- Never claim "like new" unless grade definition supports it; never invent scarcity ("only 1 left" only when stock is real).
- Privacy: consent text for analytics/newsletter; no pre-ticked boxes.

## 13. Design-system references

- **Tailwind CSS** tokens for colors/typography/spacing/radii/shadows/motion (§1.4, §7.1).
- **shadcn/ui** (Radix primitives) for accessible base components: Button, Dialog, Sheet/Drawer, Tabs, Accordion, Dropdown, Toast, Input, Select, Tooltip, Skeleton.
- **Embla Carousel** (shadcn Carousel) for hero slider, product carousels, testimonials.
- **Lucide** icons.
- **next/font** for self-hosted display + sans fonts.
- **Animation approach:** CSS transitions/animations for most interactions; a lightweight motion library (e.g., `motion`/Framer Motion) only if needed for layout animations and chat streaming polish — final choice `TBD`.
- **Images:** Cloudflare R2 + Next Image (`cdn.klarone.in`), AVIF/WebP, responsive `sizes`, priority for LCP.

## 14. Open decisions

| ID | Decision | Notes |
|---|---|---|
| OD-U01 | Final brand assets: logo, font licensing/self-hosting confirmation, and any token adjustments | Direction approved (Wellina-inspired forest/sage/lime + serif italic display); draft tokens verified from live demo (§1.4); final assets `TBD` (ties `TECH_STACK.md` OD-T08) |
| OD-U02 | Real trust stats and inspection/battery/warranty numbers | Needed before showing proof/stat sections |
| OD-U03 | Whether real reviews exist at launch | If not, hide reviews/video/press sections |
| OD-U04 | Before/after assets | Use New-vs-Refurbished comparison until genuine restoration photos exist |
| OD-U05 | Newsletter popup on/off and trigger | Optional; must not hurt LCP/consent |
| OD-U06 | Blog/journal at launch | Post-MVP unless content is ready |
| OD-U07 | Motion library choice | CSS-first; add motion library only where justified |
| OD-U08 | Product photography style guide | Needed for consistent card/PDP imagery |
