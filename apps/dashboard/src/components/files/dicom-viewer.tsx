"use client";

import { Contrast, Hand, Maximize, Ruler, SunMedium, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { DicomError, loadVolume, planeSize, renderSlice, type Plane, type Volume } from "@/lib/dicom";
import { Tabs } from "../ui";

type Tool = "window" | "pan" | "measure";
type Point = { x: number; y: number };
type Measure = { plane: Plane; slice: number; a: Point; b: Point };
type Win = { center: number; width: number };

const GOLD = "#ffc251"; // brand gold (--zad-gold)

async function fetchWithProgress(url: string, onProgress: (p: number) => void, signal: AbortSignal) {
  const res = await fetch(url, { credentials: "include", signal });
  if (!res.ok || !res.body) throw new Error(String(res.status));
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (total) onProgress(Math.round((got / total) * 100));
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all.buffer;
}

/**
 * M-03: CBCT and DICOM X-rays inside the patient file. Scroll through slices, switch between the
 * three planes, set brightness/contrast by dragging, zoom, pan and measure in millimetres.
 */
export function DicomViewer({ url }: { url: string }) {
  const t = useTranslations("files.dicom");
  const [volume, setVolume] = useState<Volume | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetchWithProgress(url, setProgress, abort.signal)
      .then(async (buffer) => {
        setProgress(100);
        // Let the "reading" label paint before the parse blocks the thread.
        await new Promise((r) => setTimeout(r, 30));
        return loadVolume(buffer);
      })
      .then(setVolume)
      .catch((e) => {
        if (abort.signal.aborted) return;
        if (e instanceof DicomError) setError(e.code === "compressed" ? t("compressed", { syntax: e.detail ?? "" }) : t(e.code));
        else setError(t("failed"));
      });
    return () => abort.abort();
  }, [url, t]);

  if (error) return <p className="rounded-lg bg-danger/10 px-4 py-10 text-center text-sm text-danger">{error}</p>;
  if (!volume)
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-3 rounded-xl bg-black text-sm text-white/80">
        <div className="h-1.5 w-56 overflow-hidden rounded-full bg-white/15">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${progress}%` }} />
        </div>
        {progress < 100 ? t("loading", { percent: progress }) : t("reading")}
      </div>
    );
  return <Viewer volume={volume} />;
}

function Viewer({ volume }: { volume: Volume }) {
  const t = useTranslations("files.dicom");
  const is3d = volume.frames.length > 1;
  const [plane, setPlane] = useState<Plane>("axial");
  const [slices, setSlices] = useState<Record<Plane, number>>({
    axial: Math.floor(volume.frames.length / 2),
    coronal: Math.floor(volume.height / 2),
    sagittal: Math.floor(volume.width / 2),
  });
  const [win, setWin] = useState<Win>(volume.window);
  const [invert, setInvert] = useState(false);
  const [tool, setTool] = useState<Tool>("window");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [measures, setMeasures] = useState<Measure[]>([]);
  const [draft, setDraft] = useState<Measure | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const offscreen = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; win: Win; pan: Point } | null>(null);

  const size = planeSize(volume, plane);
  const slice = Math.min(slices[plane], size.count - 1);
  const [dx, dy, dz] = volume.spacing;
  const fit = box.w && box.h ? Math.min(box.w / size.mmW, box.h / size.mmH) : 1;
  const scale = fit * zoom; // CSS px per mm
  const origin = { x: box.w / 2 - (size.mmW * scale) / 2 + pan.x, y: box.h / 2 - (size.mmH * scale) / 2 + pan.y };
  const toMm = (e: { clientX: number; clientY: number }): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - origin.x) / scale, y: (e.clientY - r.top - origin.y) / scale };
  };

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Grey slice into an offscreen canvas at voxel resolution.
  useEffect(() => {
    const img = renderSlice(volume, plane, slice, win, invert);
    const off = (offscreen.current ??= document.createElement("canvas"));
    off.width = img.width;
    off.height = img.height;
    off.getContext("2d")!.putImageData(img, 0, 0);
  }, [volume, plane, slice, win, invert]);

  // Scaled to physical proportions (voxels are rarely square in coronal/sagittal), plus measurements.
  useEffect(() => {
    const c = canvas.current;
    const off = offscreen.current;
    if (!c || !off || !box.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(box.w * dpr);
    c.height = Math.round(box.h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, box.w, box.h);
    ctx.imageSmoothingEnabled = zoom < 4;
    ctx.drawImage(off, origin.x, origin.y, size.mmW * scale, size.mmH * scale);

    const shown = [...measures.filter((m) => m.plane === plane && m.slice === slice), ...(draft ? [draft] : [])];
    ctx.font = "600 13px system-ui, sans-serif";
    // The page is RTL; numbers with "mm" read left to right.
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    for (const m of shown) {
      const a = { x: origin.x + m.a.x * scale, y: origin.y + m.a.y * scale };
      const b = { x: origin.x + m.b.x * scale, y: origin.y + m.b.y * scale };
      ctx.strokeStyle = GOLD;
      ctx.fillStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      for (const p of [a, b]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const label = `${Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y).toFixed(1)} mm`;
      const lx = (a.x + b.x) / 2 + 8;
      const ly = (a.y + b.y) / 2 - 8;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(lx - 4, ly - 14, tw + 8, 20);
      ctx.fillStyle = GOLD;
      ctx.fillText(label, lx, ly);
    }
  });

  // Relative to the queued value: a fast wheel fires several events before React re-renders.
  const step = (delta: number) => setSlices((s) => ({ ...s, [plane]: Math.max(0, Math.min(size.count - 1, Math.min(s[plane], size.count - 1) + delta)) }));
  const zoomBy = (f: number) => setZoom((z) => Math.max(0.5, Math.min(16, z * f)));
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setWin(volume.window);
  };

  // Wheel scrolls slices; Ctrl/⌘ + wheel (and trackpad pinch) zooms. Needs a non-passive listener.
  const onWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
    else step(e.deltaY > 0 ? 1 : -1);
  });
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const on = (e: WheelEvent) => onWheel(e);
    c.addEventListener("wheel", on, { passive: false });
    return () => c.removeEventListener("wheel", on);
  }, []);

  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, win, pan };
    if (tool === "measure") {
      const p = toMm(e);
      setDraft({ plane, slice, a: p, b: p });
    }
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (tool === "pan") setPan({ x: d.pan.x + mx, y: d.pan.y + my });
    else if (tool === "measure") setDraft((m) => m && { ...m, b: toMm(e) });
    else {
      const k = Math.max(1, volume.range.max - volume.range.min) / 600;
      setWin({ width: Math.max(1, d.win.width + mx * k), center: d.win.center + my * k });
    }
  }
  function up() {
    drag.current = null;
    if (draft && Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y) * scale > 4) setMeasures((m) => [...m, draft]);
    setDraft(null);
  }

  const toolButton = (id: Tool, icon: ReactNode, label: string) => (
    <IconButton active={tool === id} onClick={() => setTool(id)} label={label}>
      {icon}
    </IconButton>
  );
  const planes: { id: Plane; label: string }[] = [
    { id: "axial", label: t("axial") },
    { id: "coronal", label: t("coronal") },
    { id: "sagittal", label: t("sagittal") },
  ];
  const date = volume.meta.studyDate?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$3/$2/$1");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {is3d ? <Tabs<Plane> value={plane} onChange={setPlane} tabs={planes} /> : <span />}
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label={t("tools")}>
          {toolButton("window", <SunMedium className="size-4" />, t("window"))}
          {toolButton("pan", <Hand className="size-4" />, t("pan"))}
          {toolButton("measure", <Ruler className="size-4" />, t("measure"))}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <IconButton onClick={() => zoomBy(1.25)} label={t("zoomIn")}>
            <ZoomIn className="size-4" />
          </IconButton>
          <IconButton onClick={() => zoomBy(0.8)} label={t("zoomOut")}>
            <ZoomOut className="size-4" />
          </IconButton>
          <IconButton active={invert} onClick={() => setInvert((v) => !v)} label={t("invert")}>
            <Contrast className="size-4" />
          </IconButton>
          <IconButton onClick={reset} label={t("reset")}>
            <Maximize className="size-4" />
          </IconButton>
          {measures.length > 0 && (
            <IconButton onClick={() => setMeasures([])} label={t("clear")}>
              <Trash2 className="size-4" />
            </IconButton>
          )}
        </div>
      </div>

      <div
        ref={wrap}
        className="relative h-[60vh] min-h-72 overflow-hidden rounded-xl bg-black outline-none focus-visible:ring-2 focus-visible:ring-primary"
        tabIndex={0}
        aria-label={t("hint")}
        onKeyDown={(e) => {
          const keys: Record<string, () => void> = {
            ArrowUp: () => step(1),
            ArrowRight: () => step(1),
            ArrowDown: () => step(-1),
            ArrowLeft: () => step(-1),
            "+": () => zoomBy(1.25),
            "=": () => zoomBy(1.25),
            "-": () => zoomBy(0.8),
          };
          if (keys[e.key]) {
            e.preventDefault();
            keys[e.key]();
          }
        }}
      >
        <canvas
          ref={canvas}
          className={`absolute inset-0 h-full w-full touch-none ${tool === "pan" ? "cursor-grab" : "cursor-crosshair"}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onDoubleClick={reset}
        />
        <div dir="ltr" className="pointer-events-none absolute start-3 top-2 font-mono text-[11px] leading-5 text-white/80">
          {[volume.meta.modality, date].filter(Boolean).join(" · ")}
          {volume.meta.description && <div className="max-w-64 truncate">{volume.meta.description}</div>}
        </div>
        <div dir="ltr" className="pointer-events-none absolute bottom-2 end-3 text-end font-mono text-[11px] leading-5 text-white/80">
          <div>
            W {Math.round(win.width)} · L {Math.round(win.center)}
          </div>
          <div>
            {size.w}×{size.h} · {(plane === "axial" ? dx : plane === "coronal" ? dx : dy).toFixed(2)}×{(plane === "axial" ? dy : dz).toFixed(2)} mm
          </div>
          {zoom !== 1 && <div>{Math.round(zoom * 100)}%</div>}
        </div>
      </div>

      {size.count > 1 && (
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={size.count - 1}
            value={slice}
            onChange={(e) => setSlices((s) => ({ ...s, [plane]: Number(e.target.value) }))}
            className="w-full accent-[var(--primary)]"
            aria-label={t("slice", { n: slice + 1, total: size.count })}
          />
          <span className="shrink-0 text-xs tabular-nums text-muted">{t("slice", { n: slice + 1, total: size.count })}</span>
        </div>
      )}
      <p className="text-xs text-muted">{t("hint")}</p>
    </div>
  );
}

function IconButton({ active, onClick, label, children }: { active?: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`grid size-10 place-items-center rounded-lg border transition-colors ${
        active ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-surface-muted"
      }`}
    >
      {children}
    </button>
  );
}
