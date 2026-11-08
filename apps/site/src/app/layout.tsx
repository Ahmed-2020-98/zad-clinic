import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-plex-arabic",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "مركز زاد لطب الأسنان — منية النصر والمنصورة",
  description: "مركز زاد لطب الأسنان: تقويم، زراعة، علاج جذور، تركيبات وتجميل. احجز موعدك في فرع منية النصر أو المنصورة.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${plexArabic.variable} antialiased`}>
      <body className="bg-background font-sans text-foreground">{children}</body>
    </html>
  );
}
