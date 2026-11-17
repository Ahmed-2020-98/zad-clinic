import { ArrowUpLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookSection } from "@/components/layout/book-section";
import { JsonLd } from "@/components/layout/json-ld";
import { PageHero } from "@/components/layout/page-hero";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { MobileBookBar } from "@/components/mobile-book-bar";
import { services, SITE_URL } from "@/content/site";

export const metadata: Metadata = {
  title: "خدمات طب الأسنان",
  description: "خدمات مركز زاد لطب الأسنان في منية النصر والمنصورة: تقويم، زراعة، علاج جذور، تركيبات، تجميل، وأسنان الأطفال.",
  alternates: { canonical: "/services" },
};

export default function ServicesPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: "خدماتنا", item: `${SITE_URL}/services` },
          ],
        }}
      />
      <SiteHeader />
      <main>
        <PageHero
          eyebrow="خدماتنا"
          title="كل اللي ابتسامتك محتاجاه، تحت سقف واحد"
          intro="كل تخصص له طبيبه، وكل حالة ليها خطة علاج مكتوبة بخطواتها وتكلفتها قبل ما نبدأ."
          crumbs={[{ label: "خدماتنا" }]}
        />
        <section className="mx-auto max-w-7xl px-5 py-20 lg:px-10 lg:py-24">
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {services.map((s, i) => (
              <li key={s.slug} className="reveal">
                <Link
                  href={`/services/${s.slug}`}
                  className="group flex h-full flex-col rounded-3xl border border-ink/10 bg-paper-deep p-7 transition-all hover:-translate-y-1 hover:border-petrol/30 hover:shadow-xl"
                >
                  <span className="numeral font-display text-5xl font-bold leading-none" dir="ltr" aria-hidden>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h2 className="mt-5 font-display text-2xl font-bold text-petrol group-hover:text-gold-ink">{s.title}</h2>
                  <p className="mt-3 flex-1 leading-relaxed text-ink/70">{s.body}</p>
                  <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-petrol">
                    التفاصيل
                    <ArrowUpLeft className="size-4 transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <BookSection />
      </main>
      <SiteFooter />
      <MobileBookBar />
    </>
  );
}
