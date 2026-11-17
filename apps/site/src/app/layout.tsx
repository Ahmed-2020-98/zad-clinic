import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Reem_Kufi } from "next/font/google";
import type { ReactNode } from "react";
import { SITE_NAME, SITE_URL } from "@/content/site";
import "./globals.css";

const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-plex-arabic",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
});

// Geometric Kufi for headlines: echoes the rounded, geometric lettering of the logo.
const reemKufi = Reem_Kufi({
  variable: "--font-reem-kufi",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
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
    <html lang="ar" dir="rtl" className={`${plexArabic.variable} ${reemKufi.variable} antialiased`}>
      <body className="bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
