/**
 * The Zad mark redrawn from the logo image (Z with a smile-shaped base and a sparkle).
 * Approximation until the designer's SVG is in brand/ — see issue 10.
 */
export function ZadMark({ className, sparkleClassName }: { className?: string; sparkleClassName?: string }) {
  return (
    <svg viewBox="0 0 220 270" className={className} aria-hidden="true">
      <path fill="currentColor" d="M0 0H140a32 32 0 0 1 0 64H0Z" />
      <path fill="currentColor" d="M0 128 118 62h56L0 180Z" />
      <path fill="currentColor" d="M4 192c0-8 5-13 12-15l46-10 140 58c-30 38-104 50-152 22C22 232 4 214 4 192Z" />
      <path className={sparkleClassName} fill="currentColor" d="M190 118q4 30 30 34-26 4-30 34-4-30-30-34 26-4 30-34Z" />
    </svg>
  );
}

/** Four-point sparkle from the logo; the page's recurring motif. */
export function Sparkle({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true">
      <path fill="currentColor" d="M12 0q1.3 10.7 12 12-10.7 1.3-12 12-1.3-10.7-12-12 10.7-1.3 12-12Z" />
    </svg>
  );
}

export function Wordmark({ light }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <ZadMark className={`h-9 w-auto ${light ? "text-gold" : "text-petrol"}`} />
      <span className="leading-none">
        <span className={`block font-display text-xl font-bold ${light ? "text-white" : "text-petrol"}`}>مركز زاد</span>
        <span className={`mt-1 block text-[10px] font-semibold tracking-[0.3em] ${light ? "text-white/60" : "text-petrol/60"}`}>ZAD DENTAL</span>
      </span>
    </span>
  );
}
