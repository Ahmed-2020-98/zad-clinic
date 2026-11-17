import { ArrowUpLeft, Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookSection } from "@/components/layout/book-section";
import { JsonLd } from "@/components/layout/json-ld";
import { PageHero } from "@/components/layout/page-hero";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Sparkle } from "@/components/mark";
import { MobileBookBar } from "@/components/mobile-book-bar";
import { branches, doctors, serviceBySlug, services, SITE_NAME, SITE_URL } from "@/content/site";

/** Search snippets are cut around 160 characters; end on a whole word. */
function snippet(text: string, max = 160) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// Each service page is prerendered from generateStaticParams; reading the slug may block a
// navigation for the brief moment the prefetched page needs, which is fine for content pages.
export const instant = false;

// Only the services in content/site.ts exist; any other slug gets notFound() below.
export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/services/[slug]">): Promise<Metadata> {
  const service = serviceBySlug((await params).slug);
  if (!service) return {};
  return {
    title: `${service.title} في منية النصر والمنصورة`,
    description: snippet(`${service.body} ${service.intro}`),
    alternates: { canonical: `/services/${service.slug}` },
    openGraph: { title: `${service.title} | ${SITE_NAME}`, description: service.body, url: `/services/${service.slug}` },
  };
}

export default async function ServicePage({ params }: PageProps<"/services/[slug]">) {
  const service = serviceBySlug((await params).slug);
  if (!service) notFound();
  const team = doctors.filter((d) => d.specialties.includes(service.slug));
  const others = services.filter((s) => s.slug !== service.slug);
  const url = `${SITE_URL}/services/${service.slug}`;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "MedicalProcedure",
              name: service.title,
              description: service.intro,
              url,
              howPerformed: service.steps.map((st) => st.title).join("، "),
              provider: { "@type": "Dentist", name: SITE_NAME, url: SITE_URL, areaServed: branches.map((b) => b.name) },
            },
            {
              "@type": "FAQPage",
              mainEntity: service.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: "خدماتنا", item: `${SITE_URL}/services` },
                { "@type": "ListItem", position: 3, name: service.title, item: url },
              ],
            },
          ],
        }}
      />
      <SiteHeader />
      <main>
        <PageHero eyebrow="خدماتنا" title={service.title} intro={service.intro} crumbs={[{ href: "/services", label: "خدماتنا" }, { label: service.title }]}>
          <a href="#book" className="load-in mt-10 inline-flex items-center gap-2 rounded-full bg-gold px-7 py-3.5 font-semibold text-petrol-deep transition-transform hover:-translate-y-0.5">
            احجز كشف {service.title}
            <ArrowUpLeft className="size-4" aria-hidden />
          </a>
        </PageHero>

        <section className="mx-auto grid max-w-7xl gap-14 px-5 py-20 lg:grid-cols-[0.9fr_1.1fr] lg:px-10 lg:py-24">
          <div className="reveal">
            <h2 className="mb-6 font-display text-3xl font-bold text-petrol md:text-4xl">إمتى تحتاجها؟</h2>
            <ul className="space-y-4">
              {service.signs.map((sign) => (
                <li key={sign} className="flex items-start gap-3 text-lg text-ink/80">
                  <span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-petrol/10 text-petrol">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  {sign}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-ink/65">الطبيب هو اللي بيحدد العلاج المناسب بعد الكشف. المعلومات هنا للتوضيح العام.</p>
          </div>

          <div className="reveal">
            <h2 className="mb-6 font-display text-3xl font-bold text-petrol md:text-4xl">خطوات العلاج في زاد</h2>
            <ol className="relative space-y-6 border-s-2 border-dashed border-gold/50 ps-8">
              {service.steps.map((st, i) => (
                <li key={st.title} className="relative">
                  <span className="absolute -start-[2.85rem] grid size-9 place-items-center rounded-full bg-petrol font-display font-bold text-gold ring-4 ring-paper">{i + 1}</span>
                  <h3 className="font-display text-xl font-bold text-petrol">{st.title}</h3>
                  <p className="mt-1 leading-relaxed text-ink/70">{st.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {team.length > 0 && (
          <section className="mx-auto max-w-7xl px-5 pb-20 lg:px-10">
            <h2 className="mb-6 font-display text-3xl font-bold text-petrol">الأطباء</h2>
            <ul className="flex flex-wrap gap-3">
              {team.map((d) => (
                <li key={d.slug}>
                  <Link href={`/doctors#${d.slug}`} className="inline-flex flex-col rounded-2xl border border-ink/10 bg-paper-deep px-5 py-3 hover:border-petrol/30">
                    <span className="font-semibold text-petrol">{d.name}</span>
                    <span className="text-sm text-ink/65">{d.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="bg-paper-deep">
          <div className="mx-auto max-w-4xl px-5 py-20 lg:px-10">
            <h2 className="mb-8 font-display text-3xl font-bold text-petrol md:text-4xl">أسئلة بتتسأل كتير</h2>
            <div className="divide-y divide-ink/10 border-y border-ink/10">
              {service.faqs.map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg font-semibold text-petrol">
                    {f.q}
                    <Sparkle className="size-4 shrink-0 text-gold-600 transition-transform group-open:rotate-45" />
                  </summary>
                  <p className="mt-3 leading-relaxed text-ink/75">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 lg:px-10">
          <h2 className="mb-6 font-display text-2xl font-bold text-petrol">خدمات تانية</h2>
          <ul className="flex flex-wrap gap-3">
            {others.map((s) => (
              <li key={s.slug}>
                <Link href={`/services/${s.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-5 text-sm font-semibold text-petrol hover:border-petrol hover:bg-petrol hover:text-white">
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <BookSection defaultService={service.title} title={`احجز كشف ${service.title}`} />
      </main>
      <SiteFooter />
      <MobileBookBar />
    </>
  );
}
