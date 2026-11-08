import clsx from "clsx";

/**
 * Temporary wordmark in the logo's colours. Replace with the designer's file
 * (brand/logo.svg → public/logo.svg) once it is added to the repo.
 */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-petrol text-lg font-bold text-gold" aria-hidden>
        Z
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
