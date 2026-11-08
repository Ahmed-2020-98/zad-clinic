import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Reem_Kufi } from "next/font/google";
import type { ReactNode } from "react";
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
  title: "مركز زاد لطب الأسنان — منية النصر والمنصورة",
  description: "مركز زاد لطب الأسنان: تقويم، زراعة، علاج جذور، تركيبات وتجميل. سبع عيادات في فرعين وملف طبي رقمي واحد. احجز موعدك.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${plexArabic.variable} ${reemKufi.variable} antialiased`}>
      <body className="bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
