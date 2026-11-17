import { ArrowUpLeft, MapPin, Stethoscope } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookSection } from "@/components/layout/book-section";
import { JsonLd } from "@/components/layout/json-ld";
import { PageHero } from "@/components/layout/page-hero";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { MobileBookBar } from "@/components/mobile-book-bar";
import { branches, doctors, serviceBySlug, services, SITE_NAME, SITE_URL } from "@/content/site";

export const metadata: Metadata = {
  title: "أطباء مركز زاد",
  description: "فريق أطباء مركز زاد لطب الأسنان في منية النصر والمنصورة: طبيب لكل تخصص، من التقويم والزراعة لعلاج الجذور وأسنان الأطفال.",
  alternates: { canonical: "/doctors" },
};

const branchName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;

export default function DoctorsPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
                { "@type": "ListItem", position: 2, name: "أطباؤنا", item: `${SITE_URL}/doctors` },
              ],
            },
            ...doctors.map((d) => ({
              "@type": "Dentist",
              "@id": `${SITE_URL}/doctors#${d.slug}`,
              name: d.name,
              jobTitle: d.title,
              ...(d.photo ? { image: `${SITE_URL}${d.photo}` } : {}),
              ...(d.bio ? { description: d.bio } : {}),
              worksFor: { "@type": "Dentist", name: SITE_NAME, url: SITE_URL },
              knowsAbout: d.specialties.map((s) => serviceBySlug(s)?.title).filter(Boolean),
            })),
          ],
        }}
      />
      <SiteHeader />
      <main>
        <PageHero
          eyebrow="أطباؤنا"
          title="طبيب لكل تخصص"
          intro="كل حالة بيتابعها الطبيب المتخصص فيها، والملف الطبي الواحد بيخلي أي طبيب في الفرعين يشوف تاريخك كامل."
          crumbs={[{ label: "أطباؤنا" }]}
        />

        {doctors.length > 0 ? (
          <section className="mx-auto max-w-7xl px-5 py-20 lg:px-10 lg:py-24">
            <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {doctors.map((d) => (
                <li key={d.slug} id={d.slug} className="reveal scroll-mt-24 overflow-hidden rounded-3xl border border-ink/10 bg-paper-deep">
                  <div className="arch relative mx-6 mt-6 aspect-[4/5] overflow-hidden bg-gradient-to-b from-petrol to-petrol-deep">
                    {d.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={d.photo} alt={d.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <Stethoscope className="absolute inset-0 m-auto size-16 text-gold/60" aria-hidden />
                    )}
                  </div>
                  <div className="p-6">
                    <h2 className="font-display text-2xl font-bold text-petrol">{d.name}</h2>
                    <p className="mt-1 text-ink/70">{d.title}</p>
                    {d.bio && <p className="mt-4 leading-relaxed text-ink/75">{d.bio}</p>}
                    <div className="mt-5 flex flex-wrap gap-2">
                      {d.specialties.map((slug) => {
                        const s = serviceBySlug(slug);
                        return s ? (
                          <Link key={slug} href={`/services/${slug}`} className="rounded-full bg-petrol/10 px-3 py-1 text-sm font-medium text-petrol hover:bg-petrol hover:text-white">
                            {s.title}
                          </Link>
                        ) : null;
                      })}
                    </div>
                    {d.branches.length > 0 && (
                      <p className="mt-4 flex items-center gap-2 text-sm text-ink/65">
                        <MapPin className="size-4 text-gold-ink" aria-hidden />
                        {d.branches.map(branchName).join(" · ")}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          // Until the center sends its doctors, show the specialties they cover.
          <section className="mx-auto max-w-7xl px-5 py-20 lg:px-10 lg:py-24">
            <h2 className="mb-10 font-display text-3xl font-bold text-petrol md:text-4xl">التخصصات في زاد</h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((s) => (
                <li key={s.slug} className="reveal">
                  <Link href={`/services/${s.slug}`} className="group flex h-full items-start gap-4 rounded-3xl border border-ink/10 bg-paper-deep p-6 hover:border-petrol/30 hover:shadow-lg">
                    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-petrol text-gold">
                      <Stethoscope className="size-6" aria-hidden />
                    </span>
                    <span>
                      <span className="block font-display text-xl font-bold text-petrol group-hover:text-gold-ink">{s.title}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink/70">{s.body}</span>
                    </span>
                    <ArrowUpLeft className="ms-auto mt-1 size-4 shrink-0 text-gold-ink" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <BookSection />
      </main>
      <SiteFooter />
      <MobileBookBar />
    </>
  );
}
