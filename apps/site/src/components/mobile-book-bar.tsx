"use client";

import { ArrowUpLeft } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Phones only: a booking button pinned to the bottom once the hero has scrolled away,
 * hidden again while the booking form itself is on screen.
 */
export function MobileBookBar() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const hero = document.getElementById("top");
    const book = document.getElementById("book");
    if (!hero || !book) return;
    const seen = { hero: true, book: false };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === hero) seen.hero = entry.isIntersecting;
        if (entry.target === book) seen.book = entry.isIntersecting;
      }
      setShow(!seen.hero && !seen.book);
    });
    observer.observe(hero);
    observer.observe(book);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      inert={!show}
      aria-hidden={!show}
      className={`on-dark fixed inset-x-0 bottom-0 z-40 p-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] transition-transform duration-300 md:hidden ${show ? "translate-y-0" : "translate-y-full"}`}
    >
      <a
        href="#book"
        className="flex h-14 items-center justify-center gap-2 rounded-full bg-petrol-deep font-semibold text-gold shadow-[0_10px_30px_rgba(1,53,64,0.45)]"
      >
        احجز موعدك
        <ArrowUpLeft className="size-4" aria-hidden />
      </a>
    </div>
  );
}
