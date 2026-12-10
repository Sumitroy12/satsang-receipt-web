// CSV export and date-range totals, ported from the Android app's core/Report.kt.
import { LangCode, Text3 } from "./lang";
import { formatMoney, parseRupeesToPaise } from "./money";
import { ReceiptWithItems, headName, payModeLabel } from "../data/types";

const HEADER = [
  new Text3("रसीद सं.", "রসিদ নং", "Receipt No."),
  new Text3("दिनांक", "তারিখ", "Date"),
  new Text3("नाम", "নাম", "Name"),
  new Text3("मोबाइल", "মোবাইল", "Mobile"),
  new Text3("मद", "খাত", "Head"),
  new Text3("राशि", "টাকা", "Amount"),
  new Text3("भुगतान", "পেমেন্ট", "Payment"),
  new Text3("संदर्भ", "সূত্র", "Reference"),
  new Text3("स्थिति", "অবস্থা", "Status"),
  new Text3("रद्द का कारण", "বাতিলের কারণ", "Cancel reason"),
  new Text3("अतिरिक्त जानकारी", "অতিরিক্ত তথ্য", "Extra info"),
  new Text3("टिप्पणी", "মন্তব্য", "Note"),
  new Text3("पता", "ঠিকানা", "Address"),
  new Text3("संशोधित", "সংশোধিত", "Revised on"),
  new Text3("मंदिर कोड", "মন্দির কোড", "Mandir code"),
  new Text3("मंदिर", "মন্দির", "Sri Mandir"),
  new Text3("संग्रह रजिस्टर", "সংগ্রহ রেজিস্টার", "Collection register"),
  new Text3("क्षेत्र", "এলাকা", "Area"),
];

const STATUS_TEXT = {
  ACTIVE: new Text3("चालू", "চালু", "Active"),
  CANCELLED: new Text3("रद्द", "বাতিল", "Cancelled"),
};

function csvField(value: string): string {
  if (/^[\s]*[=+@-]/.test(value)) value = "'" + value;
  if (/[",\r\n]/.test(value)) return '"' + value.replace(/"/g, '""') + '"';
  return value;
}

function isoDate(epochDay: number): string {
  return new Date(epochDay * 86_400_000).toISOString().slice(0, 10);
}

/** One row per head line, cancelled receipts included with their status. BOM so Excel reads Hindi/Bengali. */
export function receiptsToCsv(
  list: ReceiptWithItems[],
  lang: LangCode,
): string {
  const header = HEADER.map((t) => t.get(lang));
  const rows: string[][] = [];
  for (const data of list) {
    const r = data.receipt;
    const extra = r.custom
      .map(
        (c) =>
          `${new Text3(c.label.hi, c.label.bn, c.label.en).get(lang)}: ${c.value}`,
      )
      .join("; ");
    for (const it of data.items) {
      rows.push([
        r.receiptNo,
        isoDate(r.epochDay),
        r.donorName,
        r.phone ?? "",
        headName(it).get(lang),
        String((it.amountPaise / 100).toFixed(2)).replace(/\.00$/, ""),
        payModeLabel[r.payMode].get(lang),
        r.refNo,
        STATUS_TEXT[r.status].get(lang),
        r.cancelReason,
        extra,
        r.note,
        r.address,
        r.editedAt ? new Date(r.editedAt).toISOString().slice(0, 10) : "",
        r.mandirCode || "SR",
        r.mandirName || "",
        r.collectionName || "",
        r.collectionArea || "",
      ]);
    }
  }
  const lines = [header, ...rows].map((row) => row.map(csvField).join(","));
  return "﻿" + lines.join("\r\n");
}

export interface ReportSummary {
  count: number;
  totalPaise: number;
  byHead: Record<string, number>;
  byMode: Record<string, number>;
}

/** Totals for a date range. Cancelled receipts are never counted. */
export function summarize(
  list: ReceiptWithItems[],
  lang: LangCode,
): ReportSummary {
  const active = list.filter((d) => d.receipt.status === "ACTIVE");
  const byHead: Record<string, number> = {};
  for (const d of active)
    for (const it of d.items)
      byHead[headName(it).get(lang)] =
        (byHead[headName(it).get(lang)] ?? 0) + it.amountPaise;
  const byMode: Record<string, number> = {};
  for (const d of active) {
    const key = payModeLabel[d.receipt.payMode].get(lang);
    byMode[key] = (byMode[key] ?? 0) + d.receipt.amountPaise;
  }
  return {
    count: active.length,
    totalPaise: active.reduce((s, d) => s + d.receipt.amountPaise, 0),
    byHead,
    byMode,
  };
}

export function inRange(
  all: ReceiptWithItems[],
  fromEpochDay: number,
  toEpochDay: number,
): ReceiptWithItems[] {
  return all
    .filter(
      (d) =>
        d.receipt.epochDay >= fromEpochDay && d.receipt.epochDay <= toEpochDay,
    )
    .sort((a, b) => a.receipt.id - b.receipt.id);
}

export const formatPaiseLabel = formatMoney;
export const parsePaiseInput = parseRupeesToPaise;
