/**
 * A tooth written the way the doctors write it on paper (Palmer): the number in its quadrant corner,
 * e.g. FDI 17 → 7⌋ (upper right), 26 → ⌊6. Primary teeth 51–85 use the letters A–E.
 */
const SIDES: Record<number, { upper: boolean; right: boolean }> = {
  1: { upper: true, right: true },
  2: { upper: true, right: false },
  3: { upper: false, right: false },
  4: { upper: false, right: true },
  5: { upper: true, right: true },
  6: { upper: true, right: false },
  7: { upper: false, right: false },
  8: { upper: false, right: true },
};

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabic = (n: number) => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]);

export function toothParts(fdi: number) {
  const quadrant = Math.floor(fdi / 10);
  const n = fdi % 10;
  const primary = quadrant >= 5;
  return { ...SIDES[quadrant], primary, symbol: primary ? "ABCDE"[n - 1] : String(n), n };
}

/** «الضرس ٧ علوي يمين» / «السن ٢ سفلي شمال» / «اللبني C علوي يمين». */
export function toothDescription(fdi: number) {
  const { upper, right, primary, symbol, n } = toothParts(fdi);
  const kind = primary ? "اللبني" : n >= 6 ? "الضرس" : "السن";
  return `${kind} ${primary ? symbol : arabic(n)} ${upper ? "علوي" : "سفلي"} ${right ? "يمين" : "شمال"}`;
}

export function ToothLabel({ fdi }: { fdi: number }) {
  const { upper, right, symbol } = toothParts(fdi);
  // As seen facing the patient: the patient's right is drawn on the left, so its line is on the right.
  const border = `${upper ? "border-b-2" : "border-t-2"} ${right ? "border-r-2" : "border-l-2"}`;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={`FDI ${fdi}`}>
      <span dir="ltr" className={`inline-block min-w-5 border-black px-1 text-center font-bold leading-tight ${border}`}>
        {symbol}
      </span>
      <span className="text-[0.85em] text-gray-600">{toothDescription(fdi)}</span>
    </span>
  );
}
