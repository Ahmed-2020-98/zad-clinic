import Link from "next/link";
import type { ReactNode } from "react";
import { Sparkle } from "../mark";

/** The dark band at the top of inner pages, with breadcrumbs back to home. */
export function PageHero({ eyebrow, title, intro, crumbs, children }: { eyebrow: string; title: string; intro?: string; crumbs: { href?: string; label: string }[]; children?: ReactNode }) {
  return (
    <section id="top" className="on-dark grain relative overflow-hidden bg-petrol-deep text-white">
      <div className="pointer-events-none absolute -end-40 -top-40 size-[34rem] rounded-full bg-gold/15 blur-[120px]" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-32 lg:px-10 lg:pb-20 lg:pt-36">
        <nav aria-label="مسار الصفحة" className="mb-8 text-sm text-white/60">
          <ol className="flex flex-wrap items-center gap-2">
            {[{ href: "/", label: "الرئيسية" }, ...crumbs].map((c, i, all) => (
              <li key={c.label} className="flex items-center gap-2">
                {c.href && i < all.length - 1 ? (
                  <Link href={c.href} className="hover:text-gold">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-white/85">
                    {c.label}
                  </span>
                )}
                {i < all.length - 1 && <span aria-hidden>‹</span>}
              </li>
            ))}
          </ol>
        </nav>
        <p className="load-in mb-5 inline-flex items-center gap-2 text-sm text-gold">
          <Sparkle className="size-3.5" />
          {eyebrow}
        </p>
        <h1 className="load-in-lcp max-w-3xl font-display text-[clamp(2.4rem,5.5vw,4.2rem)] font-bold leading-[1.2]">{title}</h1>
        {intro && <p className="load-in mt-6 max-w-2xl text-lg leading-relaxed text-white/75">{intro}</p>}
        {children}
      </div>
    </section>
  );
}
