// Indian mobile (10 digits starting 6-9, with optional 0 / 91 / +91) or a foreign number written with "+".
// Mirrors the Android app's core/Rules.kt Phone object. Returns null when not valid.

export function normalizePhone(raw: string): string | null {
  const text = raw.trim();
  if (/[^0-9 \-()+]/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+") && !digits.startsWith("91")) {
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  }
  let local: string;
  if (digits.length === 12 && digits.startsWith("91")) local = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) local = digits.slice(1);
  else local = digits;
  if (local.length === 10 && /^[6-9]/.test(local)) return "91" + local;
  return null;
}
