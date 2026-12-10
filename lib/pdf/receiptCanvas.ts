// Draws the receipt onto a canvas. Ported from the Android app's pdf/ReceiptPdf.kt: same design
// sheet (W=1752 units), same field order, same vintage maroon-on-cream look, so both apps' receipts
// look alike. Android draws real vector text into a PDF; this draws onto a <canvas> that then gets
// embedded as a high-resolution image into the PDF (see buildReceiptPdf.ts) — a deliberate trade-off
// for a browser-only, no-server build.
import { LangCode, Text3 } from "../core/lang";
import { rupeesWords } from "../core/amountWords";
import { formatMoney } from "../core/money";
import {
  PAY_MODES,
  PayMode,
  ReceiptWithItems,
  Settings,
  Head,
  headName,
} from "../data/types";
import { ACCENT, CANCEL_MARK, Option, PAPER, Pen } from "./canvasPen";

export const W = 1752;
export const MIN_HEIGHT = 897;
export const TEAR = 443;
export const MAIN_CROP = 430;
const STUB_LEFT = 38;
const STUB_RIGHT = 421;
const MAIN_LEFT = 475;
const MAIN_RIGHT = 1704;
const MAX_OPTIONS = 12;
const PHOTO_BOX = {
  left: MAIN_LEFT - 9,
  top: 26,
  right: MAIN_LEFT + 327,
  bottom: 303,
};
const HEADER_GAP = 28;

const Labels = {
  thakur: new Text3(
    "श्री श्री ठाकुर अनुकूलचन्द्र",
    "শ্রীশ্রীঠাকুর অনুকূলচন্দ্র",
    "Sree Sree Thakur Anukulchandra",
  ),
  title: new Text3("दान रसीद", "দান রসিদ", "DONATION RECEIPT"),
  counterfoil: new Text3("कार्यालय प्रति", "অফিস কপি", "Counterfoil"),
  no: new Text3("रसीद सं.", "রসিদ নং", "Receipt No."),
  date: new Text3("दिनांक", "তারিখ", "Date"),
  received: new Text3(
    "सधन्यवाद प्राप्त — श्री / श्रीमती",
    "ধন্যবাদের সহিত গৃহীত — শ্রী / শ্রীমতী",
    "Received with thanks from Shri / Smt. / Sri",
  ),
  receivedShort: new Text3("प्राप्त", "প্রদানকারী", "Received from"),
  phone: new Text3("मोबाइल", "মোবাইল", "Mobile"),
  address: new Text3("पता", "ঠিকানা", "Address"),
  collection: new Text3("संग्रह", "সংগ্রহ", "Collection"),
  purpose: new Text3(
    "दान का उद्देश्य",
    "দানের উদ্দেশ্য",
    "Purpose of Donation",
  ),
  purposeShort: new Text3("उद्देश्य", "উদ্দেশ্য", "Purpose"),
  amount: new Text3("राशि ₹", "টাকা ₹", "Amount Rs."),
  words: new Text3("रुपये (शब्दों में)", "টাকা (কথায়)", "Rupees (in words)"),
  mode: new Text3("भुगतान का तरीका", "পেমেন্টের মাধ্যম", "Mode of Payment"),
  ref: new Text3("संदर्भ", "সূত্র", "Ref."),
  note: new Text3("टिप्पणी", "মন্তব্য", "Note"),
  edited: new Text3("संशोधित", "সংশোধিত", "Revised"),
  cancelled: new Text3("रद्द", "বাতিল", "CANCELLED"),
  sign: new Text3(
    "अधिकृत हस्ताक्षर",
    "অনুমোদিত স্বাক্ষর",
    "Authorised Signature",
  ),
};

const payModeText: Record<PayMode, Text3> = {
  CASH: new Text3("नकद", "নগদ", "Cash"),
  UPI: new Text3("UPI", "UPI", "UPI"),
  CHEQUE: new Text3("चेक", "চেক", "Cheque"),
  BANK: new Text3("बैंक", "ব্যাংক", "Bank"),
};

function phoneDisplay(stored: string): string {
  if (stored.startsWith("91") && stored.length === 12)
    return "+91 " + stored.slice(2);
  return "+" + stored;
}

function dateDisplay(epochDay: number): string {
  const d = new Date(epochDay * 86_400_000);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export interface DrawInputs {
  data: ReceiptWithItems;
  settings: Settings;
  heads: Head[];
  counterfoil: boolean;
  lang: LangCode;
  /** English -> selected receipt language lookup, already resolved (see translate.ts). Empty map if not downloaded yet. */
  translations: Map<string, string>;
  portrait: HTMLImageElement | CanvasImageSource | null;
  portraitSize: { w: number; h: number } | null;
  signature: HTMLImageElement | CanvasImageSource | null;
  signatureSize: { w: number; h: number } | null;
}

/** Draws everything on the design sheet (W wide, grows tall as needed) and returns the height used. */
export function drawReceipt(
  ctx: CanvasRenderingContext2D,
  input: DrawInputs,
): number {
  const { data, settings: s, heads, counterfoil, lang, translations } = input;
  const r = data.receipt;
  const pen = new Pen(ctx);

  /** Typed text in the chosen language; English translated when that language field is blank. */
  function say(text: Text3): string {
    const exact = text.exact(lang);
    if (exact) return exact;
    if (lang !== "en" && text.en) return translations.get(text.en) || text.en;
    return text.get(lang);
  }

  const date = dateDisplay(r.epochDay);
  const phone = r.phone ? phoneDisplay(r.phone) : null;
  const custom = r.custom.filter((c) => c.onPdf);
  const address = translations.get(r.address) || r.address;

  const byHead = new Map(data.items.map((it) => [it.headId, it]));
  const several = data.items.length > 1;
  const ticked = (name: string, paise: number): Option => ({
    label: several ? `${name} ${formatMoney(paise)}` : name,
    ticked: true,
  });
  let options: Option[] = [
    ...heads.map((head): Option => {
      const item = byHead.get(head.id);
      return item
        ? ticked(say(headName(item)), item.amountPaise)
        : { label: say(headName(head)), ticked: false };
    }),
    ...data.items
      .filter((item) => !heads.some((h) => h.id === item.headId))
      .map((item) => ticked(say(headName(item)), item.amountPaise)),
  ];
  if (options.length > MAX_OPTIONS) options = options.filter((o) => o.ticked);

  // ---- left: counterfoil (office copy only) ----
  let y = 34;
  function stub(): number {
    const cx = (STUB_LEFT + STUB_RIGHT) / 2;
    y = pen.ornamented(say(s.greeting), cx, y, STUB_RIGHT - STUB_LEFT, 28) + 6;
    y =
      pen.centered(Labels.thakur.exact(lang), STUB_LEFT, STUB_RIGHT, y, 30, {
        italic: true,
      }) + 12;
    y =
      pen.centered(
        say(s.mandirName).toUpperCase(),
        STUB_LEFT,
        STUB_RIGHT,
        y,
        34,
        { bold: true },
      ) + 10;
    pen.rule(STUB_LEFT + 70, y, STUB_RIGHT - 70);
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(cx, y, 6, 0, Math.PI * 2);
    ctx.fill();
    y += 14;
    y = pen.centered(
      Labels.counterfoil.exact(lang),
      STUB_LEFT,
      STUB_RIGHT,
      y,
      32,
      { bold: true },
    );
    pen.rule(cx - 90, y + 2, cx + 90);
    y += 16;
    y = pen.field(
      Labels.no.exact(lang),
      r.receiptNo,
      STUB_LEFT,
      STUB_RIGHT,
      y,
      26,
    );
    y = pen.field(Labels.date.exact(lang), date, STUB_LEFT, STUB_RIGHT, y, 26);
    y = pen.field(
      Labels.receivedShort.exact(lang),
      r.donorName,
      STUB_LEFT,
      STUB_RIGHT,
      y,
      26,
    );
    if (address.trim())
      y = pen.field(
        Labels.address.exact(lang),
        address,
        STUB_LEFT,
        STUB_RIGHT,
        y,
        26,
      );
    y = pen.field(
      Labels.amount.exact(lang),
      formatMoney(r.amountPaise),
      STUB_LEFT,
      STUB_RIGHT,
      y,
      26,
    );
    y +=
      pen.text(
        `${Labels.purposeShort.exact(lang)} :`,
        STUB_LEFT,
        y,
        STUB_RIGHT - STUB_LEFT,
        26,
      ) + 8;
    return pen.boxes(options, STUB_LEFT, STUB_RIGHT, y, 24);
  }
  const stubBottom = counterfoil ? stub() : 0;

  // ---- right: header ----
  const portrait = s.showPhoto ? input.portrait : null;
  if (portrait && input.portraitSize) {
    pen.picture(
      portrait,
      input.portraitSize.w,
      input.portraitSize.h,
      PHOTO_BOX,
    );
  }
  const headLeft = portrait ? PHOTO_BOX.right + HEADER_GAP : MAIN_LEFT;
  const headMid = (headLeft + MAIN_RIGHT) / 2;
  y = 28;
  y =
    pen.ornamented(say(s.greeting), headMid, y, MAIN_RIGHT - headLeft, 34) + 4;
  y =
    pen.centered(Labels.thakur.exact(lang), headLeft, MAIN_RIGHT, y, 46, {
      bold: true,
      italic: true,
      oneLine: true,
    }) + 2;
  y =
    pen.centered(say(s.mandirName).toUpperCase(), headLeft, MAIN_RIGHT, y, 66, {
      bold: true,
      oneLine: true,
    }) + 2;
  if (s.showAddress && say(s.address).trim()) {
    y = pen.ornamented(say(s.address), headMid, y, MAIN_RIGHT - headLeft, 34);
  }

  // Title plate with a line on each side
  y = Math.max(y + 14, portrait ? PHOTO_BOX.bottom + HEADER_GAP : y + 14);
  const title = Labels.title.exact(lang);
  const titleWidth = pen.measureText(title, 42, true);
  const half = titleWidth / 2 + 34;
  const plateMid = (MAIN_LEFT + MAIN_RIGHT) / 2;
  ctx.fillStyle = ACCENT;
  roundRect(ctx, plateMid - half, y, half * 2, 58, 14);
  ctx.fill();
  pen.text(
    title,
    plateMid - half,
    y + (58 - pen.height(title, 600, 42, true)) / 2,
    half * 2,
    42,
    { bold: true, align: "center", color: PAPER },
  );
  pen.rule(MAIN_LEFT, y + 29, plateMid - half - 24);
  pen.rule(plateMid + half + 24, y + 29, MAIN_RIGHT);
  y += 78;

  // ---- right: details ----
  const left = MAIN_LEFT;
  const right = MAIN_RIGHT;
  const numberEnd = pen.field(
    Labels.no.exact(lang),
    r.receiptNo,
    left,
    left + 445,
    y,
    30,
  );
  const phoneEnd =
    phone === null
      ? y
      : pen.field(
          Labels.phone.exact(lang),
          phone,
          left + 465,
          right - 325,
          y,
          30,
        );
  const dateEnd = pen.field(
    Labels.date.exact(lang),
    date,
    right - 305,
    right,
    y,
    30,
  );
  y = Math.max(numberEnd, phoneEnd, dateEnd);
  const collectionLabel = [
    r.collectionName || s.collectionName,
    r.collectionArea ?? s.collectionArea,
  ]
    .filter(Boolean)
    .join(" · ");
  if (collectionLabel)
    y = pen.field(
      Labels.collection.exact(lang),
      collectionLabel,
      left,
      right,
      y,
      25,
    );
  y = pen.field(
    Labels.received.exact(lang),
    r.donorName,
    left,
    right,
    y,
    30,
    true,
  );
  y = pen.field(Labels.address.exact(lang), address, left, right, y, 30, true);
  for (const c of custom.filter((c) => !c.atSignature)) {
    y = pen.field(
      say(Text3.fromJSON(c.label)),
      c.value,
      left,
      right,
      y,
      30,
      true,
    );
  }

  const purposeLabel = `${Labels.purpose.exact(lang)} :`;
  const boxLeft = left + pen.measureText(purposeLabel, 30, false, true) + 24;
  pen.text(purposeLabel, left, y, boxLeft - left, 30, { italic: true });
  y = pen.boxes(options, boxLeft, right, y, 30) + 4;

  const amountLabel = `${Labels.amount.exact(lang)} :`;
  const amountBoxX = left + pen.measureText(amountLabel, 34, true) + 20;
  pen.text(amountLabel, left, y + 6, amountBoxX - left, 34, { bold: true });
  const money = formatMoney(r.amountPaise);
  const boxWidth = Math.max(300, pen.measureText(money, 36, true) + 40);
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(amountBoxX, y, boxWidth, 58);
  pen.text(
    money,
    amountBoxX,
    y + (58 - pen.height(money, 600, 36, true)) / 2,
    boxWidth,
    36,
    { bold: true, align: "center" },
  );
  y += 72;

  if (s.showWords) {
    y = pen.field(
      Labels.words.exact(lang),
      rupeesWords(r.amountPaise, lang),
      left,
      right,
      y,
      30,
      true,
    );
  }
  const modeLabel = `${Labels.mode.exact(lang)} :`;
  const modeLeft = left + pen.measureText(modeLabel, 30, false, true) + 24;
  pen.text(modeLabel, left, y, modeLeft - left, 30, { italic: true });
  y = pen.boxes(
    PAY_MODES.map(
      (m): Option => ({
        label: payModeText[m].exact(lang),
        ticked: m === r.payMode,
      }),
    ),
    modeLeft,
    right,
    y,
    30,
  );
  if (r.refNo.trim())
    y = pen.field(Labels.ref.exact(lang), r.refNo, left, right, y, 28);
  if (r.note.trim())
    y = pen.field(
      Labels.note.exact(lang),
      translations.get(r.note) || r.note,
      left,
      right,
      y,
      28,
    );

  // ---- right: people on the left, signature on the right ----
  y += 8;
  let peopleY = y;
  for (const c of custom.filter((c) => c.atSignature)) {
    peopleY +=
      pen.text(
        `${say(Text3.fromJSON(c.label))}: ${c.value}`,
        left,
        peopleY,
        700,
        28,
        { bold: true },
      ) + 4;
  }
  if (r.editedAt) {
    const edited = new Date(r.editedAt);
    const day = `${String(edited.getDate()).padStart(2, "0")}/${String(edited.getMonth() + 1).padStart(2, "0")}/${edited.getFullYear()}`;
    peopleY +=
      pen.text(`${Labels.edited.exact(lang)}: ${day}`, left, peopleY, 700, 24) +
      4;
  }
  let signY = y;
  if (s.showSignature) {
    if (input.signature && input.signatureSize) {
      pen.picture(
        input.signature,
        input.signatureSize.w,
        input.signatureSize.h,
        { left: right - 320, top: signY, right, bottom: signY + 70 },
      );
    }
    signY += 74;
    pen.rule(right - 340, signY, right);
    signY +=
      6 +
      pen.text(Labels.sign.exact(lang), right - 340, signY + 6, 340, 30, {
        italic: true,
        align: "center",
      });
  }
  y = Math.max(peopleY, signY);
  if (say(s.footer).trim())
    y = pen.centered(say(s.footer), left, right, y + 6, 28);

  return Math.max(MIN_HEIGHT, y + 40, stubBottom + 40);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Border with cut corners; the office copy also has the left half and the dashed tear line. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  height: number,
  counterfoil: boolean,
) {
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 4;
  const cut = 22;
  const box = (l: number, rr: number) => {
    const t = 17;
    const b = height - 22;
    ctx.beginPath();
    ctx.moveTo(l + cut, t);
    ctx.lineTo(rr - cut, t);
    ctx.lineTo(rr, t + cut);
    ctx.lineTo(rr, b - cut);
    ctx.lineTo(rr - cut, b);
    ctx.lineTo(l + cut, b);
    ctx.lineTo(l, b - cut);
    ctx.lineTo(l, t + cut);
    ctx.closePath();
    ctx.stroke();
  };
  if (counterfoil) box(15, TEAR - 2);
  box(TEAR + 2, W - 15);
  for (const x of [counterfoil ? 20 : TEAR + 7, W - 20]) {
    ctx.beginPath();
    ctx.arc(x, 22, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, height - 27, 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (!counterfoil) return;
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(TEAR, 0);
  ctx.lineTo(TEAR, height);
  ctx.stroke();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(TEAR, 17);
  ctx.lineTo(TEAR, height - 22);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  word: string,
) {
  const fontSize = w / 7;
  ctx.save();
  ctx.fillStyle = CANCEL_MARK;
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-20 * Math.PI) / 180);
  ctx.fillText(word, 0, fontSize / 3);
  ctx.restore();
}

export { Labels };
