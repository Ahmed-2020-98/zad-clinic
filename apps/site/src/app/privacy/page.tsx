import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/layout/page-hero";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "إزاي مركز زاد لطب الأسنان بيجمع بياناتك ويستخدمها ويحميها: الحجز أونلاين، والملف الطبي، ورسائل المواعيد.",
  alternates: { canonical: "/privacy" },
};

const sections: { title: string; points: string[] }[] = [
  {
    title: "البيانات اللي بنجمعها",
    points: [
      "لما تحجز من الموقع: اسمك ورقم موبايلك، والفرع والخدمة واليوم المناسب، وأي ملاحظة تكتبها.",
      "لما تكشف عندنا: بياناتك الشخصية، والتاريخ المرضي والحساسية، والأشعة والصور، والعلاج اللي اتعمل، والمدفوعات.",
      "الموقع مش بيستخدم كوكيز للتتبع ولا أدوات إعلانات.",
    ],
  },
  {
    title: "بنستخدمها في إيه",
    points: [
      "تأكيد مواعيدك وتذكيرك بيها على الواتساب، وتعليمات ما بعد العلاج والمتابعة.",
      "إن الطبيب يشوف ملفك الطبي كامل في أي فرع من فروعنا.",
      "الحسابات والفواتير والأقساط.",
      "مش بنبيع بياناتك ولا بنشاركها مع حد لأغراض إعلانية.",
    ],
  },
  {
    title: "مين يشوفها",
    points: [
      "الأطباء والموظفين المسؤولين عن علاجك بس، وكل واحد بيشوف اللي محتاجه لشغله.",
      "معامل الأسنان بتستلم اللي يلزم الشغلانة بس (مثلًا لون السن والمقاسات).",
      "الجهات الرسمية لو القانون طلب ده.",
    ],
  },
  {
    title: "إزاي بنحميها",
    points: [
      "النظام محمي بكلمات سر وصلاحيات لكل وظيفة، وكل تعديل بيتسجل.",
      "بنعمل نسخة احتياطية كل ليلة، والنسخة اللي برة السيرفر بتكون مشفّرة.",
      "الملف الطبي بيتحفظ ومش بيتمسح، عشان تاريخك العلاجي يفضل كامل.",
    ],
  },
  {
    title: "حقوقك",
    points: ["تقدر تطلب نسخة من ملفك، أو تصحيح أي بيانات غلط، أو توقف رسائل الواتساب في أي وقت. كلّمنا في أي فرع من فروعنا أو احجز من الموقع واكتب طلبك في الملاحظة."],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <PageHero eyebrow="سياسة الخصوصية" title="بياناتك أمانة عندنا" intro="إزاي بنجمع بياناتك ونستخدمها ونحميها." crumbs={[{ label: "سياسة الخصوصية" }]} />
        <section className="mx-auto max-w-3xl space-y-10 px-5 py-16 lg:px-10 lg:py-20">
          {sections.map((s) => (
            <div key={s.title}>
              <h2 className="mb-4 font-display text-2xl font-bold text-petrol">{s.title}</h2>
              <ul className="list-disc space-y-2 ps-5 text-ink/80 marker:text-gold">
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-sm text-ink/60">
            آخر تحديث: ديسمبر 2026. لو عندك أي سؤال،{" "}
            <Link href="/#book" className="text-petrol underline hover:text-gold">
              ابعتلنا من صفحة الحجز
            </Link>
            .
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
