import Link from "next/link";
import { services } from "@/content/site";
import { Wordmark } from "../mark";

export function SiteFooter() {
  return (
    <footer className="on-dark grain relative overflow-hidden bg-petrol-deep text-white/60">
      <div className="pattern-circles pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden />
      <div className="relative mx-auto flex max-w-7xl flex-col gap-10 px-5 py-14 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <Wordmark light />
          <a href="#book" className="rounded-full bg-gold px-6 py-2.5 text-sm font-semibold text-petrol-deep">
            احجز موعدك
          </a>
        </div>
        <nav aria-label="روابط الموقع" className="grid gap-8 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="mb-3 font-semibold text-white">خدماتنا</p>
            <ul className="space-y-2">
              {services.map((s) => (
                <li key={s.slug}>
                  <Link href={`/services/${s.slug}`} className="hover:text-gold">
                    {s.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-3 font-semibold text-white">المركز</p>
            <ul className="space-y-2">
              {[
                ["/doctors", "أطباؤنا"],
                ["/#file", "ملفك الطبي"],
                ["/#branches", "فروعنا"],
                ["/#book", "احجز موعد"],
                ["/privacy", "سياسة الخصوصية"],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="hover:text-gold">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <p className="select-none font-display text-[clamp(4rem,16vw,12rem)] font-bold leading-none text-white/[0.06]" aria-hidden>
          زاد
        </p>
        <p className="text-xs">© مركز زاد لطب الأسنان · منية النصر والمنصورة</p>
      </div>
    </footer>
  );
}
