import { createJPEGBasicOffsetTable, parseDicom, readEncapsulatedImageFrame, type DataSet } from "dicom-parser";
import { unzipSync } from "fflate";

/**
 * Reads a DICOM study in the browser: one .dcm (single or multi-frame) or a .zip of a series, as
 * CBCT machines export them. Frames stay in their stored type and are rescaled while drawing, so a
 * 300-slice CBCT is not copied into a second big array.
 */

type Pixels = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array;

export type Frame = { pixels: Pixels; slope: number; intercept: number };

export type Volume = {
  width: number;
  height: number;
  /** Physical size of one voxel in mm: [x (column), y (row), z (between slices)]. */
  spacing: [number, number, number];
  /** Sorted foot to head (ascending position along the slice normal). */
  frames: Frame[];
  window: { center: number; width: number };
  range: { min: number; max: number };
  /** MONOCHROME1: low values are white. */
  invert: boolean;
  meta: { modality?: string; studyDate?: string; description?: string; files: number };
};

export class DicomError extends Error {
  constructor(
    readonly code: "empty" | "compressed" | "unsupported",
    readonly detail?: string,
  ) {
    super(code);
  }
}

const UNCOMPRESSED = new Set(["1.2.840.10008.1.2", "1.2.840.10008.1.2.1", "1.2.840.10008.1.2.2"]);
const JPEG_BASELINE = "1.2.840.10008.1.2.4.50";

type Slice = Frame & {
  series: string;
  width: number;
  height: number;
  position?: number;
  instance: number;
  ds: DataSet;
};

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

function parse(bytes: Uint8Array): DataSet | null {
  try {
    return parseDicom(bytes);
  } catch {
    // Files inside some exports have no 128-byte preamble; try them as raw implicit little endian.
    try {
      const ds = parseDicom(bytes, { TransferSyntaxUID: "1.2.840.10008.1.2" });
      return ds.elements.x7fe00010 ? ds : null;
    } catch {
      return null;
    }
  }
}

/** Enhanced (multi-frame) files keep spacing and rescale in the shared functional groups. */
function shared(ds: DataSet, group: string, read: (d: DataSet) => number | undefined) {
  const inner = ds.elements.x52009229?.items?.[0]?.dataSet?.elements[group]?.items?.[0]?.dataSet;
  return inner ? read(inner) : undefined;
}

function num(ds: DataSet, tag: string, index = 0) {
  const v = ds.floatString(tag, index);
  return v === undefined || Number.isNaN(v) ? undefined : v;
}

async function decodeJpeg(bytes: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/jpeg" }));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4];
  return out;
}

function typed(buffer: ArrayBuffer, bits: number, signed: boolean): Pixels {
  if (bits === 8) return signed ? new Int8Array(buffer) : new Uint8Array(buffer);
  if (bits === 16) return signed ? new Int16Array(buffer) : new Uint16Array(buffer);
  if (bits === 32) return signed ? new Int32Array(buffer) : new Uint32Array(buffer);
  throw new DicomError("unsupported", `${bits}-bit`);
}

async function slicesOf(ds: DataSet): Promise<Slice[]> {
  const el = ds.elements.x7fe00010;
  if (!el) return [];
  const syntax = ds.string("x00020010") ?? "1.2.840.10008.1.2";
  const width = ds.uint16("x00280011") ?? 0;
  const height = ds.uint16("x00280010") ?? 0;
  const bits = ds.uint16("x00280100") ?? 16;
  const stored = ds.uint16("x00280101") ?? bits;
  const signed = ds.uint16("x00280103") === 1;
  const samples = ds.uint16("x00280002") ?? 1;
  const count = Math.max(1, ds.intString("x00280008") ?? 1);
  if (!width || !height) return [];

  const slope = num(ds, "x00281053") ?? shared(ds, "x00289145", (d) => num(d, "x00281053")) ?? 1;
  const intercept = num(ds, "x00281052") ?? shared(ds, "x00289145", (d) => num(d, "x00281052")) ?? 0;
  const base = {
    series: ds.string("x0020000e") ?? "",
    width,
    height,
    slope,
    intercept,
    instance: ds.intString("x00200013") ?? 0,
    ds,
  };

  // Position along the slice normal, so slices sort head to foot whatever the file order.
  const pos = [0, 1, 2].map((i) => num(ds, "x00200032", i));
  const ori = [0, 1, 2, 3, 4, 5].map((i) => num(ds, "x00200037", i));
  let position: number | undefined;
  if (pos.every((v) => v !== undefined)) {
    const [r0, r1, r2, c0, c1, c2] = ori.every((v) => v !== undefined) ? (ori as number[]) : [1, 0, 0, 0, 1, 0];
    const n = [r1 * c2 - r2 * c1, r2 * c0 - r0 * c2, r0 * c1 - r1 * c0];
    position = n[0] * pos[0]! + n[1] * pos[1]! + n[2] * pos[2]!;
  }

  const out: Slice[] = [];
  if (UNCOMPRESSED.has(syntax)) {
    const bytesPer = bits / 8;
    const frameBytes = width * height * samples * bytesPer;
    for (let f = 0; f < count; f++) {
      const start = ds.byteArray.byteOffset + el.dataOffset + f * frameBytes;
      if (start + frameBytes > ds.byteArray.byteOffset + ds.byteArray.byteLength) break;
      const copy = ds.byteArray.buffer.slice(start, start + frameBytes) as ArrayBuffer;
      if (syntax === "1.2.840.10008.1.2.2" && bytesPer > 1) {
        const view = new Uint8Array(copy);
        for (let i = 0; i < view.length; i += bytesPer) view.subarray(i, i + bytesPer).reverse();
      }
      let pixels = typed(copy, bits, signed);
      if (stored < bits && bits <= 16) pixels = maskBits(pixels, stored, signed);
      if (samples === 3) pixels = luminance(pixels, ds.uint16("x00280006") === 1);
      out.push({ ...base, pixels, position: count > 1 ? f : position });
    }
  } else if (syntax === JPEG_BASELINE && bits === 8 && samples === 1) {
    const fragments = el.fragments ?? [];
    const table = el.basicOffsetTable?.length ? el.basicOffsetTable : createJPEGBasicOffsetTable(ds, el);
    for (let f = 0; f < count; f++) {
      const jpeg = count === 1 && fragments.length > 1 ? concatFragments(ds, el) : readEncapsulatedImageFrame(ds, el, f, table);
      out.push({ ...base, pixels: await decodeJpeg(jpeg as Uint8Array, width, height), position: count > 1 ? f : position });
    }
  } else {
    throw new DicomError("compressed", syntax);
  }
  return out;
}

function concatFragments(ds: DataSet, el: NonNullable<DataSet["elements"][string]>) {
  const parts = (el.fragments ?? []).map((f) => ds.byteArray.subarray(f.position, f.position + f.length));
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** Bits above BitsStored can hold overlays or garbage; clear them and restore the sign. */
function maskBits(pixels: Pixels, stored: number, signed: boolean): Pixels {
  const mask = (1 << stored) - 1;
  const sign = 1 << (stored - 1);
  const out = signed ? new Int16Array(pixels.length) : pixels;
  for (let i = 0; i < pixels.length; i++) {
    let v = pixels[i] & mask;
    if (signed && v & sign) v -= 1 << stored;
    out[i] = v;
  }
  return out;
}

function luminance(rgb: Pixels, planar: boolean): Uint8Array {
  const n = rgb.length / 3;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = planar ? [rgb[i], rgb[i + n], rgb[i + 2 * n]] : [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
    out[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return out;
}

/** Robust display range: 0.5th to 99.5th percentile of a sample, so air and metal do not wash it out. */
function autoWindow(frames: Frame[]) {
  const total = frames.reduce((n, f) => n + f.pixels.length, 0);
  const step = Math.max(1, Math.floor(total / 200_000));
  const sample: number[] = [];
  let min = Infinity;
  let max = -Infinity;
  let skip = 0;
  for (const f of frames) {
    for (let i = skip; i < f.pixels.length; i += step) {
      const v = f.pixels[i] * f.slope + f.intercept;
      sample.push(v);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    skip = (skip + f.pixels.length) % step;
  }
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * 0.005)] ?? min;
  const hi = sample[Math.floor(sample.length * 0.995)] ?? max;
  return { range: { min, max }, window: { center: (lo + hi) / 2, width: Math.max(1, hi - lo) } };
}

export async function loadVolume(buffer: ArrayBuffer): Promise<Volume> {
  const bytes = new Uint8Array(buffer);
  let datasets: DataSet[];
  if (isZip(bytes)) {
    const entries = unzipSync(bytes, { filter: (f) => !f.name.endsWith("/") && !/\.(exe|dll|txt|xml|html?|pdf|jpe?g|png|ini|inf|bat|js|css)$/i.test(f.name) });
    datasets = Object.values(entries)
      .map(parse)
      .filter((d): d is DataSet => !!d?.elements.x7fe00010);
  } else {
    const ds = parse(bytes);
    datasets = ds?.elements.x7fe00010 ? [ds] : [];
  }
  if (!datasets.length) throw new DicomError("empty");

  const slices: Slice[] = [];
  let compressed: DicomError | null = null;
  for (const ds of datasets) {
    try {
      slices.push(...(await slicesOf(ds)));
    } catch (e) {
      if (e instanceof DicomError) compressed ??= e;
      else throw e;
    }
  }
  if (!slices.length) throw compressed ?? new DicomError("empty");

  // An export can hold a scout image next to the volume: keep the biggest series of one size.
  const groups = new Map<string, Slice[]>();
  for (const s of slices) {
    const key = `${s.series}|${s.width}x${s.height}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const series = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  series.sort((a, b) => (a.position !== undefined && b.position !== undefined ? a.position - b.position : a.instance - b.instance));

  const ds = series[0].ds;
  const dy = num(ds, "x00280030", 0) ?? shared(ds, "x00289110", (d) => num(d, "x00280030", 0)) ?? num(ds, "x00181164", 0) ?? 1;
  const dx = num(ds, "x00280030", 1) ?? shared(ds, "x00289110", (d) => num(d, "x00280030", 1)) ?? num(ds, "x00181164", 1) ?? dy;
  const gaps = series
    .slice(1)
    .map((s, i) => (s.position !== undefined && series[i].position !== undefined && datasets.length > 1 ? Math.abs(s.position - series[i].position!) : 0))
    .filter((g) => g > 0)
    .sort((a, b) => a - b);
  const dz =
    gaps[Math.floor(gaps.length / 2)] ??
    num(ds, "x00180088") ??
    shared(ds, "x00289110", (d) => num(d, "x00180088") ?? num(d, "x00180050")) ??
    num(ds, "x00180050") ??
    dx;

  const frames = series.map(({ pixels, slope, intercept }) => ({ pixels, slope, intercept }));
  const auto = autoWindow(frames);
  const center = num(ds, "x00281050");
  const width = num(ds, "x00281051");

  return {
    width: series[0].width,
    height: series[0].height,
    spacing: [dx, dy, dz],
    frames,
    range: auto.range,
    window: center !== undefined && width && width > 1 ? { center, width } : auto.window,
    invert: ds.string("x00280004") === "MONOCHROME1",
    meta: {
      modality: ds.string("x00080060"),
      studyDate: ds.string("x00080020"),
      description: ds.string("x0008103e") ?? ds.string("x00081030"),
      files: datasets.length,
    },
  };
}

export type Plane = "axial" | "coronal" | "sagittal";

/** Size of a plane in voxels and in mm, and how many slices it has. */
export function planeSize(v: Volume, plane: Plane) {
  const [dx, dy, dz] = v.spacing;
  const depth = v.frames.length;
  if (plane === "axial") return { w: v.width, h: v.height, mmW: v.width * dx, mmH: v.height * dy, count: depth };
  if (plane === "coronal") return { w: v.width, h: depth, mmW: v.width * dx, mmH: depth * dz, count: v.height };
  return { w: v.height, h: depth, mmW: v.height * dy, mmH: depth * dz, count: v.width };
}

/** Grey image of one slice with the given window. Coronal and sagittal show the head at the top. */
export function renderSlice(v: Volume, plane: Plane, index: number, window: { center: number; width: number }, invert: boolean): ImageData {
  const { w, h } = planeSize(v, plane);
  const img = new ImageData(w, h);
  const out = img.data;
  const lo = window.center - window.width / 2;
  const k = 255 / window.width;
  const flip = invert !== v.invert;
  const depth = v.frames.length;

  const put = (o: number, f: Frame, i: number) => {
    let g = ((f.pixels[i] * f.slope + f.intercept - lo) * k) | 0;
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    if (flip) g = 255 - g;
    out[o] = out[o + 1] = out[o + 2] = g;
    out[o + 3] = 255;
  };

  if (plane === "axial") {
    const f = v.frames[index];
    for (let i = 0; i < w * h; i++) put(i * 4, f, i);
  } else {
    for (let row = 0; row < h; row++) {
      const f = v.frames[depth - 1 - row];
      for (let col = 0; col < w; col++) {
        const i = plane === "coronal" ? index * v.width + col : col * v.width + index;
        put((row * w + col) * 4, f, i);
      }
    }
  }
  return img;
}
