// Data model, ported from the Android app's data/Entities.kt and data/Settings.kt so the
// same JSON backup file can be read by either app.
import { LangCode, Text3 } from "../core/lang";
import { DEFAULT_PAGE, Designs, PageSize, TEMPLATE_FIELD } from "../ui/layout";

export type ReceiptStatus = "ACTIVE" | "CANCELLED";
export type SendState = "NOT_SENT" | "OPENED" | "SENT_CONFIRMED";
export type PayMode = "CASH" | "UPI" | "CHEQUE" | "BANK";
export type FieldType = "TEXT" | "NUMBER" | "CHOICE";

export const PAY_MODES: PayMode[] = ["CASH", "UPI", "CHEQUE", "BANK"];

export const payModeLabel: Record<PayMode, Text3> = {
  CASH: new Text3("नकद", "নগদ", "Cash"),
  UPI: new Text3("UPI", "UPI", "UPI"),
  CHEQUE: new Text3("चेक", "চেক", "Cheque"),
  BANK: new Text3("बैंक", "ব্যাংক", "Bank"),
};

/** A donation head (मद). Never deleted, only switched off, so old reports stay correct. */
export interface Head {
  id: number;
  nameHi: string;
  nameBn: string;
  nameEn: string;
  sort: number;
  active: boolean;
  /** Comma separated rupee values shown as quick buttons, e.g. "101,501". */
  quickAmounts: string;
}

export function headName(h: Pick<Head, "nameHi" | "nameBn" | "nameEn">): Text3 {
  return new Text3(h.nameHi, h.nameBn, h.nameEn);
}

/** Extra donor information the mandir defines itself (family code, village...). */
export interface FieldDef {
  id: number;
  labelHi: string;
  labelBn: string;
  labelEn: string;
  type: FieldType;
  /** Comma separated, only for CHOICE. */
  options: string;
  required: boolean;
  onPdf: boolean;
  sort: number;
  active: boolean;
  /** Printed beside the signature (Cashier, Treasurer...); the last choice is pre-filled. */
  atSignature: boolean;
}

export function fieldLabel(
  f: Pick<FieldDef, "labelHi" | "labelBn" | "labelEn">,
): Text3 {
  return new Text3(f.labelHi, f.labelBn, f.labelEn);
}

export function fieldOptions(f: FieldDef): string[] {
  return f.options
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Value of one extra field, frozen into the receipt (label included). */
export interface CustomValue {
  label: { hi: string; bn: string; en: string };
  value: string;
  onPdf: boolean;
  fieldId: number;
  atSignature: boolean;
}

/** One head line of a receipt. Names are copied so renaming a head never changes old receipts. */
export interface ReceiptItem {
  headId: number;
  nameHi: string;
  nameBn: string;
  nameEn: string;
  amountPaise: number;
}

export interface HistoryEntry {
  at: number;
  epochDay: number;
  donorName: string;
  phone: string;
  address: string;
  amountPaise: number;
  payMode: PayMode;
  refNo: string;
  note: string;
  custom: CustomValue[];
  items: { name: string; amountPaise: number }[];
}

export interface Receipt {
  collectionId?: string;
  collectionName?: string;
  collectionArea?: string;
  mandirName?: string;
  mandirCode?: string;
  cloudRevision?: number;
  id: number;
  fy: string;
  seq: number;
  receiptNo: string;
  epochDay: number;
  donorName: string;
  phone: string | null;
  amountPaise: number;
  payMode: PayMode;
  refNo: string;
  note: string;
  status: ReceiptStatus;
  cancelReason: string;
  /** Set by an administrator; staff never receive a deleted receipt. */
  deletedAt?: string | null;
  deletedBy?: string;
  sendState: SendState;
  createdAt: number;
  sentAt: number | null;
  custom: CustomValue[];
  lang: LangCode;
  address: string;
  history: HistoryEntry[];
  editedAt: number | null;
}

export interface ReceiptWithItems {
  receipt: Receipt;
  items: ReceiptItem[];
}

/** Everything the mandir can customise that is not a list. Mirrors data/Settings.kt. */
export interface Settings {
  collectionId: string;
  collectionArea: string;
  collectionName: string;
  mandirCode: string;
  setupDone: boolean;
  mandirName: Text3;
  greeting: Text3;
  address: Text3;
  footer: Text3;
  prefix: string;
  /** Lowest serial allowed in financial year [floorFy]. */
  floorFy: string;
  floor: number;
  /** Blank = built-in template. Placeholders: {name} {amount} {no} {date} {mandir} */
  message: Text3;
  showPhoto: boolean;
  showWords: boolean;
  showAddress: boolean;
  showSignature: boolean;
  /** The sheet the receipt is printed on. */
  page: PageSize;
  uiLang: LangCode;
  languagePreferenceVersion?: number;
  templePhotoDataUrl: string;
  lastBackupAt: number;
  /** Legacy receipt photo, retained for backup compatibility; templePhotoDataUrl is the active photo. */
  logoDataUrl: string;
  /** Data URL of the uploaded signature image. */
  signatureDataUrl: string;
  /** SHA-256 of the PIN that gates Restore. Empty = still the first-run default (see lib/ui/devPin.ts). */
  devPinHash: string;
  /** Receipt layout, look and labels per language (see lib/ui/layout.ts). */
  designs: Designs;
  /** Extra photos for slots 1 and 2 (data URLs; "" = empty slot, positions are kept). */
  extraPhotos: string[];
  /** Greeting and Thakur line above the mandir name. */
  showInvocation: boolean;
}

export function defaultSettings(): Settings {
  return {
    collectionId: "",
    collectionArea: "",
    collectionName: "Arghya collection",
    mandirCode: "SR",
    setupDone: false,
    mandirName: new Text3(
      "सत्संग श्री मंदिर",
      "সৎসঙ্গ শ্রী মন্দির",
      "Satsang Sri Mandir",
    ),
    greeting: new Text3(
      "वन्दे पुरुषोत्तमम् · जय गुरु",
      "বন্দে পুরুষোত্তমম্ · জয়গুরু",
      "Bande Purushottamam · Joyguru",
    ),
    address: new Text3(""),
    footer: new Text3(""),
    prefix: "SR",
    floorFy: "",
    floor: 1,
    message: new Text3(""),
    showPhoto: false,
    showWords: true,
    showAddress: true,
    showSignature: true,
    page: { ...DEFAULT_PAGE },
    uiLang: "en",
    languagePreferenceVersion: 1,
    templePhotoDataUrl: "",
    lastBackupAt: 0,
    logoDataUrl: "",
    signatureDataUrl: "",
    devPinHash: "",
    designs: {},
    extraPhotos: [],
    showInvocation: false,
  };
}

/** Extra fields of the default receipt. They behave like any other field once saved or switched off. */
const templateField = (
  id: number,
  labelHi: string,
  labelBn: string,
  labelEn: string,
): FieldDef => ({
  id, labelHi, labelBn, labelEn,
  type: "TEXT",
  options: "",
  required: false,
  onPdf: true,
  sort: id,
  active: true,
  atSignature: false,
});

export const TEMPLATE_FIELDS: FieldDef[] = [
  templateField(TEMPLATE_FIELD.familyCode, "परिवार कोड", "পরিবার কোড", "Family Code"),
  templateField(TEMPLATE_FIELD.eventTime, "सत्संग/उत्सव दिनांक और समय", "সৎসঙ্গ/উৎসবের তারিখ ও সময়", "Satsang/Utsav Date and Time"),
  templateField(TEMPLATE_FIELD.venue, "स्थान", "স্থান", "Venue"),
  templateField(TEMPLATE_FIELD.generatedBy, "रसीद बनाने वाले", "রসিদ প্রস্তুতকারী", "Acknowledgement Generated By"),
];

/** Saved fields plus any template field the mandir has not saved its own version of. */
export function withTemplateFields(saved: FieldDef[]): FieldDef[] {
  const missing = TEMPLATE_FIELDS.filter(
    (t) => !saved.some((f) => f.id === t.id || f.labelEn.trim().toLowerCase() === t.labelEn.toLowerCase()),
  );
  return [...saved, ...missing].sort((a, b) => a.sort - b.sort || a.id - b.id);
}

/** A receipt that is checked but not yet saved (no final number). Mirrors ui/Draft.kt's NewReceipt. */
export interface NewReceiptInput {
  collectionId?: string;
  requestId?: string;
  baseRevision?: number;
  date: Date;
  donorName: string;
  phone: string | null;
  address: string;
  payMode: PayMode;
  refNo: string;
  note: string;
  items: ReceiptItem[];
  custom: CustomValue[];
  lang: LangCode;
  /** Id of the saved receipt being edited; null for a new one. */
  editId: number | null;
}
