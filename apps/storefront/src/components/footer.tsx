import Link from "next/link";

const footerLinks = {
  shop: [
    { name: "All Laptops", href: "/laptops" },
    { name: "Gaming", href: "/collections/gaming" },
    { name: "Student / College", href: "/collections/student" },
    { name: "Business / Office", href: "/collections/business" },
    { name: "Creator", href: "/collections/creator" },
    { name: "Lightweight", href: "/collections/lightweight" },
    { name: "Under ₹30,000", href: "/collections/under-30000" },
    { name: "Under ₹50,000", href: "/collections/under-50000" },
  ],
  help: [
    { name: "Find your order", href: "/orders/lookup" },
    { name: "How we refurbish", href: "/refurb-process" },
    { name: "Grades explained", href: "/grades" },
    { name: "Warranty & returns", href: "/warranty" },
    { name: "Shipping & delivery", href: "/shipping" },
    { name: "Payment options", href: "/payments" },
    { name: "FAQ", href: "/faq" },
  ],
  company: [
    { name: "About Klarone", href: "/about" },
    { name: "Sustainability", href: "/sustainability" },
    { name: "Careers", href: "/careers" },
    { name: "Press", href: "/press" },
    { name: "Blog", href: "/blog" },
  ],
  legal: [
    { name: "Privacy policy", href: "/privacy" },
    { name: "Terms of service", href: "/terms" },
    { name: "Refund policy", href: "/refunds" },
    { name: "Cookie policy", href: "/cookies" },
    { name: "Accessibility", href: "/accessibility" },
  ],
};

export function Footer() {
  return (
    <footer className="border-t border-border bg-sage-50">
      <div className="container mx-auto px-4 py-12 md:py-16">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-5">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="flex items-center gap-2 font-heading text-xl font-semibold text-forest-950">
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-forest-950 text-cream-50">
                K
              </span>
              <span>Klarone</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm text-forest-700">
              India&apos;s most honest refurbished laptop store. Every unit is tested, graded, and backed by a written warranty.
              No fake reviews, no hidden fees — just good laptops at fair prices.
            </p>
            <p className="mt-2 text-xs text-forest-600">
              Klarone is a brand of Krishna Infotech Solutions Pvt. Ltd. GSTIN: 27AABCK1234Z1
            </p>
          </div>

          {/* Shop */}
          <nav aria-label="Shop">
            <h3 className="font-heading font-semibold text-forest-950">Shop</h3>
            <ul className="mt-4 space-y-3">
              {footerLinks.shop.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-sm text-forest-700 hover:text-forest-950 transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Help */}
          <nav aria-label="Help">
            <h3 className="font-heading font-semibold text-forest-950">Help</h3>
            <ul className="mt-4 space-y-3">
              {footerLinks.help.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-sm text-forest-700 hover:text-forest-950 transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Company */}
          <nav aria-label="Company">
            <h3 className="font-heading font-semibold text-forest-950">Company</h3>
            <ul className="mt-4 space-y-3">
              {footerLinks.company.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-sm text-forest-700 hover:text-forest-950 transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Legal */}
          <nav aria-label="Legal">
            <h3 className="font-heading font-semibold text-forest-950">Legal</h3>
            <ul className="mt-4 space-y-3">
              {footerLinks.legal.map((link) => (
                <li key={link.name}>
                  <Link href={link.href} className="text-sm text-forest-700 hover:text-forest-950 transition-colors">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-border pt-8 md:flex-row">
          <p className="text-xs text-forest-600">
            &copy; {new Date().getFullYear()} Klarone. All rights reserved.
          </p>
          <div className="flex items-center gap-4">
            <a href="https://twitter.com/klarone" target="_blank" rel="noopener noreferrer" className="text-forest-600 hover:text-forest-950" aria-label="Twitter">
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 9.24-3.308.54L12.45 12.22l-6.14 7.89-3.296-.54 8.662-9.743L.867 2.25h3.31l6.832 7.886L12 7.04l4.43 3.096 6.54-7.886Z"/></svg>
            </a>
            <a href="https://linkedin.com/company/klarone" target="_blank" rel="noopener noreferrer" className="text-forest-600 hover:text-forest-950" aria-label="LinkedIn">
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z"/></svg>
            </a>
            <a href="https://github.com/klarone" target="_blank" rel="noopener noreferrer" className="text-forest-600 hover:text-forest-950" aria-label="GitHub">
              <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/></svg>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}