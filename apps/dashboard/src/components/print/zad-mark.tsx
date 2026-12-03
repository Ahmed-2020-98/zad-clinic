/**
 * The Zad mark redrawn from the center's printed paper: a bold Z whose lower stroke curves back,
 * with a four-point star. Swap for the designer's file (brand/incoming/logo) when it arrives.
 */
export function ZadMark({ className, color = "#02505F", star = "#02505F" }: { className?: string; color?: string; star?: string }) {
  return (
    <svg viewBox="0 0 100 112" className={className} aria-hidden>
      <path fill={color} d="M16 6h58a10 10 0 0 1 8.4 15.4L48 72h22a14 14 0 0 0 0-28h-2a8 8 0 0 1 0-16h2a30 30 0 0 1 0 60H26a10 10 0 0 1-8.4-15.4L52 22H16a8 8 0 0 1 0-16Z" />
      <path fill={star} d="M84 86c1.4 6.6 3.4 8.6 10 10-6.6 1.4-8.6 3.4-10 10-1.4-6.6-3.4-8.6-10-10 6.6-1.4 8.6-3.4 10-10Z" />
    </svg>
  );
}
