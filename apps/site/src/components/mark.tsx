import type { CSSProperties } from "react";

// The logo pieces come from the designer's file (public/brand, built by scripts/brand/build.py).
// They are used as CSS masks so each one takes the text colour (text-gold, text-white/5, …).
const masked = (file: string, ratio: string): CSSProperties => ({
  aspectRatio: ratio,
  backgroundColor: "currentColor",
  maskImage: `url(/brand/${file})`,
  maskSize: "contain",
  maskRepeat: "no-repeat",
  maskPosition: "center",
  WebkitMaskImage: `url(/brand/${file})`,
  WebkitMaskSize: "contain",
  WebkitMaskRepeat: "no-repeat",
  WebkitMaskPosition: "center",
});

/** The Zad mark: the Z with its star. Size it by height (`h-9 w-auto`). */
export function ZadMark({ className }: { className?: string }) {
  return <span className={`inline-block ${className ?? ""}`} style={masked("mark-white.png", "347 / 400")} aria-hidden="true" />;
}

/** Four-point sparkle from the logo; the page's recurring motif. */
export function Sparkle({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true">
      <path fill="currentColor" d="M12 0q1.3 10.7 12 12-10.7 1.3-12 12-1.3-10.7-12-12 10.7-1.3 12-12Z" />
    </svg>
  );
}

/** The horizontal logo: the mark on the right, the name "مركز زاد" in its own lettering on the left. */
export function Wordmark({ light }: { light?: boolean }) {
  return (
    <span className={`flex items-center gap-2.5 ${light ? "text-white" : "text-petrol"}`}>
      <ZadMark className="h-9 w-auto" />
      <span className="inline-block h-7 w-auto" style={masked("name-white.png", "556 / 160")} role="img" aria-label="مركز زاد" />
    </span>
  );
}
