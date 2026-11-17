import Link from "next/link";
import { Wordmark } from "../mark";

const LINKS = [
  { href: "/services", label: "خدماتنا" },
  { href: "/doctors", label: "أطباؤنا" },
  { href: "/#file", label: "ملفك الطبي" },
  { href: "/#branches", label: "فروعنا" },
];

/** Sits over the dark hero of every page. */
export function SiteHeader() {
  return (
    <header className="on-dark absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 lg:px-10">
        <Link href="/" aria-label="مركز زاد، الصفحة الرئيسية">
          <Wordmark light />
        </Link>
        <nav aria-label="الأقسام" className="hidden items-center gap-2 text-sm text-white/75 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md px-3 py-2.5 transition-colors hover:text-gold">
              {l.label}
            </Link>
          ))}
        </nav>
        <a
          href="#book"
          className="rounded-full border border-gold/60 px-5 py-2.5 text-sm font-semibold text-gold transition-colors hover:bg-gold hover:text-petrol-deep"
        >
          احجز موعد
        </a>
      </div>
    </header>
  );
}
