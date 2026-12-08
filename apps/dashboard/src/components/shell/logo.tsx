import clsx from "clsx";

/** The Zad mark from the designer's logo (public/brand, built by scripts/brand/build.py) with the name. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-petrol p-[7px]" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/mark-white.png" alt="" width={347} height={400} className="h-full w-auto" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="text-base font-bold">مركز زاد</span>
          <span className="text-[11px] font-medium tracking-wide text-muted">ZAD DENTAL</span>
        </span>
      )}
    </span>
  );
}
