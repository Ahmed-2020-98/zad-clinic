import clsx from "clsx";
import { ZadMark } from "../print/zad-mark";

/** The Zad mark (redrawn from the printed pad until the designer's file arrives) with the name. */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <span className="grid size-9 place-items-center rounded-xl bg-petrol p-1.5" aria-hidden>
        <ZadMark className="h-full" color="#FFFFFF" star="#FFC352" />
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
