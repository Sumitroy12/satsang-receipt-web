// What the user has typed in the receipt form (new or edit). Ported from ui/Draft.kt.
import { Text3, LangCode } from "../core/lang";
import { parseRupeesToPaise } from "../core/money";
import { normalizePhone } from "../core/phone";
import {
  CustomValue,
  FieldDef,
  Head,
  NewReceiptInput,
  PayMode,
  ReceiptItem,
  ReceiptWithItems,
  fieldLabel,
} from "../data/types";
import { Str } from "./strings";

export interface Draft {
  baseRevision?: number;
  editId: number | null;
  date: Date;
  name: string;
  phone: string;
  address: string;
  amounts: Record<number, string>;
  extras: Record<number, string>;
  payMode: PayMode;
  refNo: string;
  note: string;
  lang: LangCode;
  /** Lines of the receipt being edited: they keep their saved names. */
  original: ReceiptItem[];
  /** Saved values whose field was since removed or switched off. Kept unless the user removes them. */
  kept: CustomValue[];
}

export function emptyDraft(lang: LangCode): Draft {
  return {
    editId: null,
    date: new Date(),
    name: "",
    phone: "",
    address: "",
    amounts: {},
    extras: {},
    payMode: "CASH",
    refNo: "",
    note: "",
    lang,
    original: [],
    kept: [],
  };
}

/** Heads shown in the form: active ones, plus any the edited receipt already uses. */
export function formHeads(draft: Draft, all: Head[]): Head[] {
  const used = new Set(draft.original.map((it) => it.headId));
  const known = new Set(all.map((h) => h.id));
  const extra = draft.original
    .filter((it) => !known.has(it.headId))
    .map((it): Head => ({
      id: it.headId,
      nameHi: it.nameHi,
      nameBn: it.nameBn,
      nameEn: it.nameEn,
      sort: 0,
      active: false,
      quickAmounts: "",
    }));
  return [...all.filter((h) => h.active || used.has(h.id)), ...extra];
}

/** Live total for the bottom bar; invalid entries count as zero. */
export function totalPaise(draft: Draft, heads: Head[]): number {
  return formHeads(draft, heads).reduce((sum, h) => sum + (parseRupeesToPaise(draft.amounts[h.id] ?? "") ?? 0), 0);
}

export type DraftResult = { ok: true; receipt: NewReceiptInput } | { ok: false; message: Text3 };

/** Form validation. All input rules are here, mirroring ui/Draft.kt validate(). */
export function validateDraft(draft: Draft, heads: Head[], fields: FieldDef[]): DraftResult {
  if (!draft.name.trim()) return { ok: false, message: Str.needName };
  let number: string | null = null;
  if (draft.phone.trim()) {
    number = normalizePhone(draft.phone);
    if (!number) return { ok: false, message: Str.badPhone };
  }
  const saved = new Map(draft.original.map((it) => [it.headId, it]));
  const items: ReceiptItem[] = [];
  for (const head of formHeads(draft, heads)) {
    const typed = (draft.amounts[head.id] ?? "").trim();
    if (!typed || typed === "0") continue;
    const paise = parseRupeesToPaise(typed);
    if (paise === null) return { ok: false, message: Str.badAmount };
    const old = saved.get(head.id);
    items.push({
      headId: head.id,
      nameHi: old?.nameHi ?? head.nameHi,
      nameBn: old?.nameBn ?? head.nameBn,
      nameEn: old?.nameEn ?? head.nameEn,
      amountPaise: paise,
    });
  }
  if (items.length === 0) return { ok: false, message: Str.needAmount };

  const custom: CustomValue[] = [];
  for (const field of fields.filter((f) => f.active)) {
    const value = (draft.extras[field.id] ?? "").trim();
    if (!value && field.required) {
      const label = fieldLabel(field);
      const line = (l: LangCode) => `${label.get(l)}: ${Str.needField.get(l)}`;
      return { ok: false, message: new Text3(line("hi"), line("bn"), line("en")) };
    }
    // An empty optional field is kept too, so it still shows its label and blank line on the receipt.
    const label = fieldLabel(field);
    custom.push({ label: label.toJSON(), value, onPdf: field.onPdf, fieldId: field.id, atSignature: field.atSignature });
  }

  return {
    ok: true,
    receipt: {
      date: draft.date,
      donorName: draft.name,
      phone: number,
      address: draft.address,
      payMode: draft.payMode,
      refNo: draft.refNo,
      note: draft.note,
      items,
      custom: [...custom, ...draft.kept],
      lang: draft.lang,
      editId: draft.editId,
      baseRevision: draft.baseRevision,
    },
  };
}

/** Splits saved values into "belongs to a current field" and "field no longer there". */
export function splitCustom(saved: CustomValue[], fields: FieldDef[]): { extras: Record<number, string>; kept: CustomValue[] } {
  const extras: Record<number, string> = {};
  const kept: CustomValue[] = [];
  const active = fields.filter((f) => f.active);
  for (const value of saved) {
    const field = active.find((f) => f.id === value.fieldId) ?? active.find((f) => f.labelEn === value.label.en && f.labelHi === value.label.hi);
    if (field && extras[field.id] === undefined) extras[field.id] = value.value;
    else kept.push(value);
  }
  return { extras, kept };
}

/** Form filled with a saved receipt, for editing it. */
export function draftFromReceipt(data: ReceiptWithItems, fields: FieldDef[]): Draft {
  const r = data.receipt;
  const { extras, kept } = splitCustom(r.custom, fields);
  const amounts: Record<number, string> = {};
  for (const it of data.items) amounts[it.headId] = (it.amountPaise / 100).toString();
  return {
    editId: r.id,
    baseRevision: r.cloudRevision,
    date: new Date(r.epochDay * 86_400_000),
    name: r.donorName,
    phone: r.phone ? "+" + r.phone : "",
    address: r.address,
    amounts,
    extras,
    payMode: r.payMode,
    refNo: r.refNo,
    note: r.note,
    lang: r.lang,
    original: data.items,
    kept,
  };
}
