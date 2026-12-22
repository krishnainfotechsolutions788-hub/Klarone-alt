import { listProducts } from "@/lib/medusa";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { products, error } = await listProducts();

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-12 px-6 py-14">
      <header className="flex flex-col gap-4">
        <span className="w-fit rounded-full bg-[#E3F6A4] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#0B2A1B]">
          Phase 1 · Walking skeleton
        </span>
        <h1 className="text-4xl font-semibold tracking-tight text-[#0B2A1B] sm:text-5xl">
          Refurbished laptops, chosen for how you&apos;ll use them.
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-[#123A26]/80">
          Klarone is being built for India — college, gaming, office, coding,
          and creative work in plain language. Tell us what you need it for; we
          will not make you speak RAM or SSD.
        </p>
      </header>

      <section
        aria-labelledby="catalog-heading"
        className="rounded-3xl bg-[#E9EED8] p-6 sm:p-8"
      >
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="catalog-heading" className="text-xl font-semibold">
            Products from Medusa
          </h2>
          <span className="text-sm text-[#123A26]/70">
            {products.length} {products.length === 1 ? "item" : "items"}
          </span>
        </div>

        {error ? (
          <div className="rounded-2xl bg-white/70 p-5 text-sm leading-relaxed">
            <p className="font-medium">Backend not connected yet</p>
            <p className="mt-1 text-[#123A26]/80">{error}</p>
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl bg-white/70 p-5 text-sm leading-relaxed">
            <p className="font-medium">No products yet</p>
            <p className="mt-1 text-[#123A26]/80">
              The Medusa catalog is reachable but empty. Seeded refurbished
              laptops arrive in Phase 2.
            </p>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <li
                key={product.id}
                className="rounded-2xl bg-white p-4 shadow-sm"
              >
                <p className="font-medium">{product.title}</p>
                <p className="mt-1 text-xs text-[#123A26]/60">{product.id}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="text-xs text-[#123A26]/60">
        Phase 1 scaffold — docs are the source of truth (
        <code>docs/IMPLEMENTATION_PLAN.md</code>).
      </footer>
    </main>
  );
}
