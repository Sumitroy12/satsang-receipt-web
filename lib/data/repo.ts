"use client";
// All rules about creating and changing receipts. Screens never write to the database directly.
// Ported from the Android app's data/ReceiptRepository.kt.
import { fiscalYear, nextSeq, receiptNumber } from "../core/numbering";
import {
  getReceipt,
  loadSettings,
  maxSeqForFy,
  nextReceiptId,
  putReceipt,
} from "./db";
import {
  NewReceiptInput,
  Receipt,
  ReceiptStatus,
  ReceiptWithItems,
} from "./types";
import { cloudEnabled, cloudSave, cloudSetReceiptDeleted } from "./cloud";
import { currentCollection } from "./gateway";

function epochDay(d: Date): number {
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000,
  );
}

export function epochDayToDate(day: number): Date {
  return new Date(day * 86_400_000);
}

class ValidationError extends Error {}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function build(input: NewReceiptInput): Promise<ReceiptWithItems> {
  if (!input.donorName.trim()) throw new ValidationError("name required");
  if (
    input.items.length === 0 ||
    input.items.some((it) => it.amountPaise <= 0)
  ) {
    throw new ValidationError("amount required");
  }
  const dateOnly = new Date(input.date);
  dateOnly.setHours(0, 0, 0, 0);
  if (dateOnly.getTime() > startOfToday().getTime())
    throw new ValidationError("future date");

  const s = await loadSettings();
  const fy = fiscalYear(input.date);
  const amountPaise = input.items.reduce((sum, it) => sum + it.amountPaise, 0);

  if (input.editId != null) {
    const old = await getReceipt(input.editId);
    if (!old) throw new ValidationError("receipt gone");
    if (cloudEnabled && input.baseRevision !== old.receipt.cloudRevision)
      throw new ValidationError(
        "Receipt changed on another device. Refresh and reopen the receipt.",
      );
    if (old.receipt.status !== "ACTIVE") throw new ValidationError("cancelled");
    if (old.receipt.fy !== fy)
      throw new ValidationError("other financial year");
    const now = Date.now();
    const history = [
      ...old.receipt.history,
      {
        at: now,
        epochDay: old.receipt.epochDay,
        donorName: old.receipt.donorName,
        phone: old.receipt.phone ?? "",
        address: old.receipt.address,
        amountPaise: old.receipt.amountPaise,
        payMode: old.receipt.payMode,
        refNo: old.receipt.refNo,
        note: old.receipt.note,
        custom: old.receipt.custom,
        items: old.items.map((it) => ({
          name: it.nameEn || it.nameHi,
          amountPaise: it.amountPaise,
        })),
      },
    ];
    const edited: Receipt = {
      ...old.receipt,
      epochDay: epochDay(input.date),
      donorName: input.donorName.trim(),
      phone: input.phone,
      address: input.address.trim(),
      amountPaise,
      payMode: input.payMode,
      refNo: input.refNo.trim(),
      note: input.note.trim(),
      custom: input.custom,
      lang: input.lang,
      history,
      editedAt: now,
      // The donor has the old version: it must be sent again.
      sendState: "NOT_SENT",
      sentAt: null,
    };
    return { receipt: edited, items: input.items };
  }

  const seq = cloudEnabled
    ? 0
    : nextSeq(await maxSeqForFy(fy), fy, s.floorFy, s.floor);
  const id = cloudEnabled ? 0 : await nextReceiptId();
  const receipt: Receipt = {
    collectionId: input.collectionId,
    collectionArea: s.collectionArea,
    collectionName: s.collectionName,
    mandirCode: s.mandirCode,
    mandirName: s.mandirName.en,
    id,
    fy,
    seq,
    receiptNo: cloudEnabled
      ? "Assigned on save"
      : receiptNumber(s.prefix, fy, seq),
    epochDay: epochDay(input.date),
    donorName: input.donorName.trim(),
    phone: input.phone,
    amountPaise,
    payMode: input.payMode,
    refNo: input.refNo.trim(),
    note: input.note.trim(),
    status: "ACTIVE",
    cancelReason: "",
    sendState: "NOT_SENT",
    createdAt: Date.now(),
    sentAt: null,
    custom: input.custom,
    lang: input.lang,
    address: input.address.trim(),
    history: [],
    editedAt: null,
  };
  return { receipt, items: input.items };
}

/** The receipt as it would be saved now. Used for preview; number can still change until Save. */
export async function previewReceipt(
  input: NewReceiptInput,
): Promise<ReceiptWithItems> {
  input.collectionId ??= currentCollection()?.id;
  input.requestId ??= crypto.randomUUID();
  return build(input);
}

/** Saves a new receipt, or the edit of an old one. */
export async function saveReceipt(
  input: NewReceiptInput,
): Promise<ReceiptWithItems> {
  input.collectionId ??= currentCollection()?.id;
  const draft = await build(input);
  if (cloudEnabled)
    return cloudSave(
      draft,
      input.editId != null,
      (input.requestId ??= crypto.randomUUID()),
    );
  await putReceipt(draft);
  return draft;
}

async function change(
  id: number,
  edit: (r: Receipt) => Receipt,
): Promise<void> {
  const row = await getReceipt(id);
  if (!row) return;
  await putReceipt({ receipt: edit(row.receipt), items: row.items });
}

export async function markOpened(id: number): Promise<void> {
  await change(id, (r) =>
    r.sendState === "NOT_SENT" ? { ...r, sendState: "OPENED" } : r,
  );
}

export async function markSent(id: number): Promise<void> {
  await change(id, (r) => ({
    ...r,
    sendState: "SENT_CONFIRMED",
    sentAt: Date.now(),
  }));
}

export async function cancelReceipt(id: number, reason: string): Promise<void> {
  if (!reason.trim()) throw new ValidationError("reason required");
  await change(id, (r) => ({
    ...r,
    status: "CANCELLED" as ReceiptStatus,
    cancelReason: reason.trim(),
  }));
}

/** Phone is the only thing that may be corrected after saving. A new number means "not sent yet". */
/** Administrators only. A deleted receipt is hidden from staff and kept, and an administrator can restore it. */
export async function setReceiptDeleted(id: number, deleted: boolean): Promise<void> {
  if (cloudEnabled) return cloudSetReceiptDeleted(id, deleted);
  await change(id, (r) => ({ ...r, deletedAt: deleted ? new Date().toISOString() : null }));
}

export async function changePhone(
  id: number,
  phone: string | null,
): Promise<void> {
  await change(id, (r) => ({
    ...r,
    phone,
    sendState: "NOT_SENT",
    sentAt: null,
  }));
}

/** Head and field names are stored in all languages, so a receipt can be reprinted in any of them. */
export async function changeLang(
  id: number,
  lang: Receipt["lang"],
): Promise<void> {
  await change(id, (r) => ({ ...r, lang }));
}

export { ValidationError };
