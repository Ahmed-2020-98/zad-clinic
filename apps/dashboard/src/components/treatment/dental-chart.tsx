"use client";

import { useTranslations } from "next-intl";
import { useState, type Dispatch, type SetStateAction } from "react";
import { useSession } from "@/lib/session";
import type { TreatmentItem } from "@/lib/types";
import { cx } from "../ui";

/**
 * FDI chart as the dentist sees the patient: patient's right on the viewer's left.
 * Permanent 11–48, primary 51–85 (ADR / spec: FDI including primary teeth).
 */
const PERMANENT = {
  upper: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  lower: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
};
const PRIMARY = {
  upper: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  lower: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
};

type Kind = "incisor" | "canine" | "premolar" | "molar";

/** Primary dentition has no premolars: 4 and 5 are molars. */
function kindOf(tooth: number): Kind {
  const n = tooth % 10;
  if (n <= 2) return "incisor";
  if (n === 3) return "canine";
  if (tooth > 50) return "molar";
  return n <= 5 ? "premolar" : "molar";
}

// Crown (y 0–16) and roots (y 15–40) in a 24×40 box, drawn for a lower tooth; upper teeth are flipped.
const SHAPES: Record<Kind, { crown: string; roots: string; width: number }> = {
  incisor: { crown: "M7 2 Q12 0 17 2 L18 14 Q12 17 6 14 Z", roots: "M8 15 Q12 17 16 15 L13 36 Q12 38 11 36 Z", width: 30 },
  canine: { crown: "M7 4 L12 0 L17 4 L18 14 Q12 17 6 14 Z", roots: "M8 15 Q12 17 16 15 L13 39 Q12 40 11 39 Z", width: 32 },
  premolar: { crown: "M5 3 Q12 0 19 3 L19 14 Q12 17 5 14 Z", roots: "M7 15 Q12 17 17 15 L13 35 Q12 37 11 35 Z", width: 34 },
  molar: { crown: "M2 3 Q7 0 12 2 Q17 0 22 3 L22 14 Q12 17 2 14 Z", roots: "M4 15 L6 34 Q7 36 8 34 L10 16 Z M14 16 L16 34 Q17 36 18 34 L20 15 Z", width: 42 },
};

export type ToothState = "open" | "done" | null;

/** A tooth needing work (diagnosed/planned) shows as open even if other work on it is done. */
export function toothStates(items: TreatmentItem[]): Map<number, { state: ToothState; names: string[] }> {
  const map = new Map<number, { state: ToothState; names: string[] }>();
  for (const item of items) {
    if (!item.tooth || item.status === "cancelled") continue;
    const entry = map.get(item.tooth) ?? { state: null, names: [] };
    const open = item.status === "diagnosed" || item.status === "planned";
    entry.state = open ? "open" : entry.state === "open" ? "open" : "done";
    entry.names.push(item.procedure.name_ar);
    map.set(item.tooth, entry);
  }
  return map;
}

function Tooth({ number, upper, state, selected, label, onToggle }: { number: number; upper: boolean; state: ToothState; selected: boolean; label: string; onToggle: () => void }) {
  const shape = SHAPES[kindOf(number)];
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      className={cx(
        "group flex shrink-0 flex-col items-center gap-1 rounded-lg px-0.5 py-1 transition-colors",
        upper ? "flex-col-reverse" : "flex-col",
        selected ? "bg-primary/15 ring-2 ring-primary" : "hover:bg-surface-muted",
      )}
      style={{ width: shape.width }}
    >
      <svg viewBox="0 0 24 40" className="h-14 w-full" style={upper ? { transform: "scaleY(-1)" } : undefined} aria-hidden>
        <path d={shape.roots} className="fill-surface-muted stroke-border" strokeWidth={1} />
        <path
          d={shape.crown}
          strokeWidth={1.4}
          className={cx(
            state === "open" && "fill-warning-soft stroke-warning",
            state === "done" && "fill-primary/25 stroke-primary",
            !state && "fill-surface stroke-muted/60",
            selected && "stroke-primary",
          )}
        />
      </svg>
      <span className={cx("text-[11px] font-semibold tabular-nums", selected ? "text-primary" : "text-muted")}>{number}</span>
    </button>
  );
}

export function DentalChart({ items, selected, onChange }: { items: TreatmentItem[]; selected: number[]; onChange: Dispatch<SetStateAction<number[]>> }) {
  const t = useTranslations("treatment");
  const { locale } = useSession();
  const [dentition, setDentition] = useState<"permanent" | "primary">(() => (items.some((i) => (i.tooth ?? 0) > 50) ? "primary" : "permanent"));
  const states = toothStates(items);
  const rows = dentition === "permanent" ? PERMANENT : PRIMARY;

  // Functional update: quick successive taps each see the latest selection.
  const toggle = (n: number) => onChange((current) => (current.includes(n) ? current.filter((x) => x !== n) : [...current, n]));
  const labelFor = (n: number) => {
    const s = states.get(n);
    const status = s?.state === "open" ? t("status.diagnosed") : s?.state === "done" ? t("status.completed") : "";
    return [locale === "ar" ? `سن ${n}` : `Tooth ${n}`, status, s?.names.join("، ")].filter(Boolean).join(" — ");
  };

  const row = (teeth: number[], upper: boolean) => (
    <div className="flex items-end justify-center gap-0.5" dir="ltr">
      {teeth.map((n, i) => (
        <div key={n} className={cx("flex", i === teeth.length / 2 && "ms-3 border-s-2 border-dashed border-border ps-3")}>
          <Tooth number={n} upper={upper} state={states.get(n)?.state ?? null} selected={selected.includes(n)} label={labelFor(n)} onToggle={() => toggle(n)} />
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label={t("chart")} className="inline-flex rounded-lg border border-border p-0.5 text-sm">
          {(["permanent", "primary"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={dentition === d}
              onClick={() => {
                setDentition(d);
                onChange([]);
              }}
              className={cx("rounded-md px-3 py-1.5", dentition === d ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
            >
              {t(d)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm border border-warning bg-warning-soft" /> {t("status.diagnosed")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm border border-primary bg-primary/25" /> {t("status.completed")}
          </span>
        </div>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="mx-auto flex w-max flex-col gap-2">
          <p className="text-center text-xs text-muted">{t("upper")}</p>
          {row(rows.upper, true)}
          <div className="my-1 border-t border-border" />
          {row(rows.lower, false)}
          <p className="text-center text-xs text-muted">{t("lower")}</p>
        </div>
      </div>
    </div>
  );
}
