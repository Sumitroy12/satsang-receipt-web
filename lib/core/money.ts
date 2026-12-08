// Money is always kept as paise (integer) to avoid float rounding errors, same as the Android app.

export function formatMoney(paise: number): string {
  const rupees = Math.round(paise) / 100;
  const isInt = Number.isInteger(rupees);
  const fixed = isInt ? String(rupees) : rupees.toFixed(2);
  const [intPart, decPart] = fixed.split(".");
  return "₹" + groupIndian(intPart) + (decPart ? "." + decPart : "");
}

/** Indian digit grouping: last 3 digits, then groups of 2 (1,23,456). */
function groupIndian(digits: string): string {
  const neg = digits.startsWith("-");
  const d = neg ? digits.slice(1) : digits;
  if (d.length <= 3) return (neg ? "-" : "") + d;
  const last3 = d.slice(-3);
  const rest = d.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + grouped + "," + last3;
}

/** Parses a rupee string (e.g. "1,250.50" or "1250") typed by the user into paise. Returns null if invalid. */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Math.round(parseFloat(cleaned) * 100);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
