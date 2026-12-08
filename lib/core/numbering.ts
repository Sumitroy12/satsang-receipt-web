// Indian financial year numbering, mirrors the Android app's core/Numbering.kt.
// FY runs 1 April -> 31 March. "2026-27" covers 1 Apr 2026 - 31 Mar 2027.

export function fiscalYear(date: Date): string {
  const y = date.getFullYear();
  const startYear = date.getMonth() >= 3 ? y : y - 1; // month 3 = April (0-indexed)
  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endYearShort}`;
}

/** "SR/2026-27/0001" — prefix is configurable per mandir; serial is zero-padded to 4 digits. */
export function receiptNumber(prefix: string, fy: string, serial: number): string {
  return [prefix.trim(), fy, String(serial).padStart(4, "0")].filter(Boolean).join("/");
}

/**
 * Next serial for [fy]. [floor] comes from settings (old receipt book, or after a restore) and
 * applies only to [floorFy]. Never returns a number already used.
 */
export function nextSeq(maxUsed: number | null, fy: string, floorFy: string, floor: number): number {
  return Math.max((maxUsed ?? 0) + 1, fy === floorFy ? floor : 1);
}
