import type { Metadata } from "next";
import { Rubik } from "next/font/google";
import type { ReactNode } from "react";
import { SITE_NAME, SITE_URL } from "@/content/site";
import "./globals.css";

// Rubik: the brand font for body and headlines (Latin in the guide; its Arabic
// stands in for the paid "RB"). Headlines use it in bold, as the guide does.
const rubik = Rubik({
  variable: "--font-rubik",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "مركز زاد لطب الأسنان — منية النصر والمنصورة",
    template: `%s | ${SITE_NAME}`,
  },
  description: "مركز زاد لطب الأسنان: تقويم، زراعة، علاج جذور، تركيبات وتجميل. سبع عيادات في فرعين وملف طبي رقمي واحد. احجز موعدك.",
  alternates: { canonical: "/" },
  openGraph: { type: "website", locale: "ar_EG", siteName: SITE_NAME, url: "/" },
  // Search engines may index the site only on its real domain; set NEXT_PUBLIC_SITE_URL there.
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${rubik.variable} antialiased`}>
      <body className="bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
