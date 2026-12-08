"use client";
// Everything that sends a receipt out of the browser. The user always presses Send themselves.
// Ported from the Android app's share/Sharing.kt, adapted to the Web Share API (no WhatsApp
// deep link exists on the web the way "jid" works on Android, so WhatsApp always shows its own
// chat/contact picker here — the same as the Android app's own fallback when the donor's number
// is not recognised).
import { formatMoney } from "../core/money";
import { Receipt, Settings } from "../data/types";

const defaultMessage = {
  hi: "नमस्ते {name} जी, ₹{amount} का अर्घ्य प्राप्त हुआ। रसीद {no}, दिनांक {date}। जय गुरु। - {mandir}",
  bn: "নমস্কার {name}, ₹{amount} অর্ঘ্য গৃহীত হলো। রসিদ {no}, তারিখ {date}। জয়গুরু। - {mandir}",
  en: "Namaskar {name}, we received ₹{amount}. Receipt {no}, date {date}. Joyguru. - {mandir}",
} as const;

export function buildMessage(receipt: Receipt, settings: Settings): string {
  const lang = receipt.lang;
  const template = settings.message.exact(lang) || defaultMessage[lang];
  const date = new Date(receipt.epochDay * 86_400_000);
  const values: Record<string, string> = {
    amount: formatMoney(receipt.amountPaise).replace("₹", ""),
    no: receipt.receiptNo,
    date: `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`,
    mandir: settings.mandirName.get(lang),
    name: receipt.donorName,
  };
  // Single pass: a donor name containing "{no}" is not expanded again.
  return template.replace(/\{(\w+)\}/g, (full, key: string) => values[key] ?? full);
}

/** True when the Web Share API can share a file of this type on this browser (mainly Android Chrome). */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    const probe = new File([""], "probe.pdf", { type: "application/pdf" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Opens the share sheet with the PDF (and message, where the target app accepts both). */
export async function shareFile(file: File, text: string): Promise<boolean> {
  if (!canShareFiles()) return false;
  try {
    await navigator.share({ files: [file], text });
    return true;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return false; // user cancelled, not a failure
    console.warn("share failed", e);
    return false;
  }
}

/** Downloads the file directly (desktop / iPhone, or when the share sheet is not available). */
export function downloadFile(file: Blob, filename: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
