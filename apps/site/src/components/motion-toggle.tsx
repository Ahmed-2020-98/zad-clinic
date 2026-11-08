"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";

/** Pauses every looping decoration on the page (ribbon, sparkles, floating tags). */
export function MotionToggle() {
  const [paused, setPaused] = useState(false);

  function toggle() {
    const next = !paused;
    setPaused(next);
    document.documentElement.dataset.motion = next ? "paused" : "running";
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={paused}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-petrol-deep text-gold transition-transform hover:scale-105"
    >
      {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
      <span className="sr-only">{paused ? "تشغيل الحركة" : "إيقاف الحركة"}</span>
    </button>
  );
}
