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
import { CANCEL_MARK, FieldLook, Option, Pen } from "./canvasPen";
import { fontSpec } from "./fonts";
import { DEFAULT_THEME, Design, Photo, REQUIRED_KEYS, resolveRows, SHEET_WIDTH, styleOf, Theme } from "../ui/layout";

export const W = 1752;
export const MIN_HEIGHT = 897;
export const TEAR = 443;
export const MAIN_CROP = 430;
const STUB_LEFT = 38;
const STUB_RIGHT = 421;
const MAIN_LEFT = 475;
const MAIN_RIGHT = 1704;
const MAX_OPTIONS = 12;
/** x of the donor copy's left edge: photo positions are measured from it. */
const SHEET_LEFT = W - SHEET_WIDTH;

const Labels = {
  thakur: new Text3(
    "श्री श्री ठाकुर अनुकूलचन्द्र",
    "শ্রীশ্রীঠাকুর অনুকূলচন্দ্র",
    "Sree Sree Thakur Anukulchandra",
  ),
  title: new Text3("पावती", "প্রাপ্তি স্বীকার", "ACKNOWLEDGEMENT"),
  counterfoil: new Text3("कार्यालय प्रति", "অফিস কপি", "Counterfoil"),
  no: new Text3("रसीद सं.", "রসিদ নং", "Receipt No."),
  date: new Text3("दिनांक", "তারিখ", "Date"),
  received: new Text3(
    "सधन्यवाद प्राप्त — श्री / श्रीमती / सुश्री",
    "ধন্যবাদের সহিত গৃহীত — শ্রী / শ্রীমতী / সুশ্রী",
    "Received with thanks from Shri./Smt./Ms.",
  ),
  receivedShort: new Text3("प्राप्त", "প্রদানকারী", "Received from"),
  phone: new Text3("मोबाइल नंबर", "মোবাইল নম্বর", "Mobile Number"),
  address: new Text3("पता", "ঠিকানা", "Address"),
  collection: new Text3("संग्रह", "সংগ্রহ", "Collection"),
  purpose: new Text3(
    "दान का उद्देश्य",
    "দানের উদ্দেশ্য",
    "Purpose of Donation",
  ),
  purposeShort: new Text3("उद्देश्य", "উদ্দেশ্য", "Purpose"),
  amount: new Text3("राशि (₹)", "পরিমাণ (₹)", "Amount (in ₹)"),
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

const LOCALE: Record<LangCode, string> = {
  en: "en-GB",
  hi: "hi-IN-u-nu-latn",
  bn: "bn-IN-u-nu-latn",
};

function longDate(epochDay: number, lang: LangCode): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(epochDay * 86_400_000));
}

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
  /** 2 on wide (landscape) pages: the rows go side by side. */
  columns: 1 | 2;
  /** Extra space put between rows, so a receipt fills a fixed page instead of leaving gaps. */
  rowSpread: number;
  /** Loaded photos by slot id; a slot without a picture is simply not drawn. */
  photoImages: Map<number, { img: CanvasImageSource; w: number; h: number }>;
  signature: HTMLImageElement | CanvasImageSource | null;
  signatureSize: { w: number; h: number } | null;
  /** Already resolved for [lang] (see resolveDesign). */
  design: Design;
  /** The playground asks where each thing was drawn. */
  onBlock?: (block: Block) => void;
}

export interface Block {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The width its content needs on one line. */
  natural?: number;
}

/** One placeable thing in a row: how wide it would like to be, and how to draw it. */
interface Cell {
  natural: number;
  draw: (left: number, right: number, top: number) => number;
}

/** Draws everything on the design sheet (W wide, grows tall as needed) and returns the height used. */
export function drawReceipt(
  ctx: CanvasRenderingContext2D,
  input: DrawInputs,
): number {
  const { data, settings: s, heads, counterfoil, lang, translations } = input;
  const r = data.receipt;
  const { design } = input;
  const theme = design.theme;
  const pen = new Pen(ctx, theme);
  const size = (key: string, base: number) =>
    // Two columns are half as wide: text is set a little smaller so each row still fits on one line.
    base * theme.fontScale * styleOf(design, key).size * (input.columns === 2 ? 0.82 : 1);
  const label = (key: string, fallback: string) =>
    design.labels[key] || fallback;
  /** A heading in its own look: colour, weight, italics, alignment and size. Returns the bottom. */
  const heading = (
    key: string,
    value: string,
    left: number,
    right: number,
    top: number,
    base: number,
    extra: { bold?: boolean; oneLine?: boolean } = {},
  ): number => {
    const st = styleOf(design, key);
    const px = size(key, base);
    const color = st.color || theme.accent;
    const bold = st.bold || extra.bold === true;
    const align = st.align || "center";
    if (align === "center")
      return pen.centered(value, left, right, top, px, { bold, italic: st.italic, oneLine: extra.oneLine, color });
    return top + pen.text(value, left, top, right - left, px, { bold, italic: st.italic, align, color });
  };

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


  // ---- right: header ----
  let y = 40;
  const photoRect = (p: Photo) => {
    const image = input.photoImages.get(p.id);
    return p.show && image ? { x: SHEET_LEFT + p.x, y: p.y, w: p.w, h: (p.w * image.h) / image.w } : null;
  };
  const drawPhoto = (p: Photo) => {
    const rect = photoRect(p);
    if (!rect) return;
    ctx.save();
    ctx.globalAlpha = p.opacity;
    ctx.drawImage(input.photoImages.get(p.id)!.img, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
    input.onBlock?.({ key: `photo:${p.id}`, ...rect });
  };
  for (const p of design.photos.filter((p) => p.mode !== "front")) drawPhoto(p);

  /** Photos the text must go around. */
  const walls = design.photos
    .filter((p) => p.mode === "wrap")
    .map(photoRect)
    .filter((r) => r !== null);
  const PHOTO_GAP = 24;
  /** Where [x, x + w] at [top] (h tall) may be used: beside a photo if there is room, else below it. */
  function around(x: number, w: number, top: number, h: number, min: number) {
    for (const p of [...walls].sort((a, b) => a.y - b.y)) {
      const wallTop = p.y - PHOTO_GAP / 2;
      const wallBottom = p.y + p.h + PHOTO_GAP / 2;
      if (top + h <= wallTop || top >= wallBottom || x + w <= p.x - PHOTO_GAP || x >= p.x + p.w + PHOTO_GAP) continue;
      const before = p.x - PHOTO_GAP - x;
      const after = x + w - (p.x + p.w + PHOTO_GAP);
      if (Math.max(before, after) < Math.min(w, min)) top = wallBottom;
      else if (after > before) {
        x = p.x + p.w + PHOTO_GAP;
        w = after;
      } else w = before;
    }
    return { x, w, top };
  }

  y = 40;
  if (s.showInvocation) {
    const room = around(MAIN_LEFT, MAIN_RIGHT - MAIN_LEFT, y, 100, 500);
    const mid = room.x + room.w / 2;
    y = pen.ornamented(say(s.greeting), mid, room.top, room.w, size("mandirAddress", 30)) + 4;
    y = pen.centered(Labels.thakur.exact(lang), room.x, room.x + room.w, y, size("mandirAddress", 40), {
      bold: true,
      italic: true,
      oneLine: true,
    }) + 2;
  }

  const hidden = (key: string) => styleOf(design, key).hidden && !REQUIRED_KEYS.includes(key);
  const headerCell = (key: string): Cell | null => {
    if (hidden(key)) return null;
    const full = MAIN_RIGHT - MAIN_LEFT;
    if (key === "mandir")
      return {
        natural: full,
        draw: (l, r2, top) => heading(key, say(s.mandirName).toUpperCase(), l, r2, top, 72, { bold: true, oneLine: true }) + 4,
      };
    if (key === "mandirAddress") {
      if (!s.showAddress || !say(s.address).trim()) return null;
      return {
        natural: full,
        draw: (l, r2, top) => heading(key, say(s.address).toUpperCase(), l, r2, top, 32, { bold: true, oneLine: true }),
      };
    }
    // Title plate with a line on each side
    const title = label("title", Labels.title.exact(lang));
    const titleSize = size("title", 42);
    const plateHeight = titleSize * 1.4;
    const plate = () => Math.min(pen.measureText(title, titleSize, true) / 2 + 34, 520);
    return {
      natural: plate() * 2,
      draw: (l, r2, top) => {
        const half = Math.min(plate(), (r2 - l) / 2);
        const mid = (l + r2) / 2;
        ctx.fillStyle = styleOf(design, "title").color || theme.accent;
        roundRect(ctx, mid - half, top, half * 2, plateHeight, 14);
        ctx.fill();
        pen.text(
          title,
          mid - half,
          top + (plateHeight - pen.height(title, half * 2, titleSize, true)) / 2 + titleSize * 0.08,
          half * 2,
          titleSize,
          { bold: true, align: "center", color: theme.paper },
        );
        pen.rule(l, top + plateHeight / 2, mid - half - 24);
        pen.rule(mid + half + 24, top + plateHeight / 2, r2);
        return top + plateHeight;
      },
    };
  };

  // ---- right: details ----
  /** The field's own colour, bold and underline; anything not set follows the theme. */
  const look = (key: string): FieldLook => {
    const st = styleOf(design, key);
    return {
      ink: st.color || undefined,
      valueBold: st.bold,
      underline: st.underline === "theme" ? undefined : st.underline,
      underlineColor: st.underlineColor || undefined,
      underlineWidth: st.underlineWidth || undefined,
    };
  };
  const fieldCell = (key: string, fallback: string, value: string, base = 30): Cell | null => {
    // An empty field still shows its label and blank line, so the receipt keeps the layout it was designed with.
    const text = label(key, fallback);
    const px = size(key, base);
    return {
      natural: pen.measureText(`${text} :`, px, false, true) + 18 + pen.measureText(value, px),
      draw: (l, r2, top) => pen.field(text, value, l, r2, top, px, true, look(key)),
    };
  };
  const collectionLabel = [
    r.collectionName || s.collectionName,
    r.collectionArea ?? s.collectionArea,
  ]
    .filter(Boolean)
    .join(" · ");
  const purpose = data.items
    .map((it) =>
      several ? `${say(headName(it))} ${formatMoney(it.amountPaise)}` : say(headName(it)),
    )
    .join(", ");

  const cell = (key: string): Cell | null => {
    if (key.startsWith("cf:")) return cfCell(key);
    const st = styleOf(design, key);
    if (st.hidden && !REQUIRED_KEYS.includes(key)) return null;
    switch (key) {
      case "no":
        return fieldCell(key, Labels.no.exact(lang), r.receiptNo);
      case "date":
        return fieldCell(key, Labels.date.exact(lang), longDate(r.epochDay, lang));
      case "donor":
        return fieldCell(key, Labels.received.exact(lang), r.donorName);
      case "address":
        return fieldCell(key, Labels.address.exact(lang), address);
      case "phone":
        return fieldCell(key, Labels.phone.exact(lang), r.phone ? r.phone.replace(/^91(?=\d{10}$)/, "") : "");
      case "words":
        return s.showWords ? fieldCell(key, Labels.words.exact(lang), rupeesWords(r.amountPaise, lang)) : null;
      case "purpose":
        return fieldCell(key, Labels.purpose.exact(lang), purpose);
      case "note":
        return fieldCell(key, Labels.note.exact(lang), translations.get(r.note) || r.note);
      case "ref":
        return fieldCell(key, Labels.ref.exact(lang), r.refNo);
      case "collection":
        return fieldCell(key, Labels.collection.exact(lang), collectionLabel);
      case "mode": {
        const text = `${label(key, Labels.mode.exact(lang))} :`;
        const px = size(key, 30);
        const boxes = PAY_MODES.filter((m) => m === "CASH" || m === "UPI" || m === r.payMode).map(
          (m): Option => ({ label: payModeText[m].exact(lang), ticked: m === r.payMode }),
        );
        const lead = pen.measureText(text, px, false, true) + 24;
        return {
          natural: boxes.reduce((w, o) => w + px * 0.8 + 50 + pen.measureText(o.label, px, o.ticked), lead),
          draw: (l, r2, top) => {
            pen.text(text, l, top, lead, px, { italic: true, color: st.color || theme.ink });
            return pen.boxes(boxes, l + lead, r2, top, px) + 4;
          },
        };
      }
      case "amount": {
        const text = `${label(key, Labels.amount.exact(lang))} :`;
        const px = size(key, 34);
        const money = formatMoney(r.amountPaise).replace("₹", "").trim();
        const lead = pen.measureText(text, px, false, true) + 24;
        const boxWidth = Math.max(px * 9, pen.measureText(money, px, true) + 48);
        const boxHeight = px * 1.75;
        return {
          natural: lead + boxWidth,
          draw: (l, _r2, top) => {
            pen.text(text, l, top + px * 0.2, lead, px, { italic: true, color: st.color || theme.ink });
            ctx.strokeStyle = st.color || theme.accent;
            ctx.lineWidth = theme.lineWidth + 1;
            roundRect(ctx, l + lead, top, boxWidth, boxHeight, 14);
            ctx.stroke();
            pen.text(money, l + lead + 22, top + (boxHeight - px * 1.25) / 2, boxWidth - 30, px, { bold: true, color: st.color || theme.ink });
            return top + boxHeight + px * 0.4;
          },
        };
      }
      case "sign": {
        if (!s.showSignature) return null;
        const px = size(key, 30);
        const text = label(key, Labels.sign.exact(lang));
        return {
          natural: 360,
          draw: (_l, r2, top) => {
            const scale = st.size;
            if (input.signature && input.signatureSize)
              pen.picture(input.signature, input.signatureSize.w, input.signatureSize.h, {
                left: r2 - 320 * scale,
                top,
                right: r2,
                bottom: top + 80 * scale,
              });
            const ruleY = top + 84 * scale;
            pen.rule(r2 - 340, ruleY, r2, "solid");
            return ruleY + 8 + pen.text(text, r2 - 340, ruleY + 8, 340, px, { italic: true, align: "center" });
          },
        };
      }
    }
    if (key.startsWith("line:"))
      return {
        natural: 200,
        draw: (l, r2, top) => {
          pen.rule(l, top + 10, r2, st.underline === "theme" ? theme.line : st.underline, st.color || theme.accent, st.underlineWidth || theme.lineWidth);
          return top + 26;
        },
      };
    if (key.startsWith("deco:"))
      return {
        natural: 200,
        draw: (l, r2, top) => {
          const mid = (l + r2) / 2;
          const k = st.size;
          const middle = top + 16 * k;
          const colour = st.color || theme.accent;
          pen.rule(l, middle, mid - 48 * k, "solid", colour, st.underlineWidth || theme.lineWidth);
          pen.rule(mid + 48 * k, middle, r2, "solid", colour, st.underlineWidth || theme.lineWidth);
          ctx.save();
          ctx.fillStyle = colour;
          ctx.strokeStyle = colour;
          for (const [dx, big] of [[-28, 7], [0, 13], [28, 7]])
            if (st.ornament !== "none") ornament(ctx, st.ornament, mid + dx * k, middle, big * k, 1, 1, theme.paper);
          ctx.restore();
          return top + 32 * k + 8;
        },
      };
    const own = custom.find((c) => `f:${c.fieldId}` === key);
    return own ? fieldCell(key, say(Text3.fromJSON(own.label)), own.value) : null;
  };

  const rows = resolveRows(
    design.rows,
    custom.map((c) => ({ key: `f:${c.fieldId}`, atSignature: c.atSignature })),
  );
  const HEADER = ["mandir", "mandirAddress", "title"];
  const elementCell = (key: string) => (HEADER.includes(key) ? headerCell(key) : cell(key));

  /** Draws one element in a box [x, x + w] from [top] and reports where it landed. */
  const place = (key: string, c: Cell, x: number, w: number, top: number): number => {
    const st = styleOf(design, key);
    ctx.save();
    ctx.globalAlpha = st.opacity;
    pen.leading = st.lineHeight;
    let end: number;
    if (!st.wrap && c.natural > w) {
      // One line only: shrink the whole element until it fits its box.
      const k = w / c.natural;
      ctx.translate(x, top);
      ctx.scale(k, k);
      end = top + c.draw(0, c.natural, 0) * k;
    } else end = c.draw(x, x + w, top);
    pen.leading = 1.25;
    ctx.restore();
    input.onBlock?.({ key, x, y: top, w, h: end - top, natural: c.natural });
    return end;
  };

  /** How tall an element would be in a box, without painting it. */
  const measure = (key: string, c: Cell, x: number, w: number, top: number): number => {
    const st = styleOf(design, key);
    ctx.save();
    ctx.globalAlpha = 0;
    pen.leading = st.lineHeight;
    const k = !st.wrap && c.natural > w ? w / c.natural : 1;
    const h = k < 1 ? (c.draw(x, x + c.natural, top) - top) * k : c.draw(x, x + w, top) - top;
    pen.leading = 1.25;
    ctx.restore();
    return h;
  };

  /** The office copy's parts: the same kinds of rows as the receipt, in the left-hand panel. */
  const cfCell = (key: string): Cell | null => {
    if (styleOf(design, key).hidden) return null;
    const full = STUB_RIGHT - STUB_LEFT;
    switch (key) {
      case "cf:greeting":
        return {
          natural: full,
          draw: (l, r2, top) => pen.ornamented(say(s.greeting), (l + r2) / 2, top, r2 - l, size(key, 28)) + 6,
        };
      case "cf:thakur":
        return {
          natural: full,
          draw: (l, r2, top) => pen.centered(Labels.thakur.exact(lang), l, r2, top, size(key, 30), { italic: true }) + 12,
        };
      case "cf:mandir":
        return {
          natural: full,
          draw: (l, r2, top) => pen.centered(say(s.mandirName).toUpperCase(), l, r2, top, size(key, 34), { bold: true }) + 10,
        };
      case "cf:title":
        return {
          natural: full,
          draw: (l, r2, top) => {
            const mid = (l + r2) / 2;
            const bottom = pen.centered(label(key, Labels.counterfoil.exact(lang)), l, r2, top, size(key, 32), { bold: true });
            pen.rule(mid - 90, bottom + 2, mid + 90);
            return bottom + 16;
          },
        };
      case "cf:no":
        return fieldCell(key, Labels.no.exact(lang), r.receiptNo, 26);
      case "cf:date":
        return fieldCell(key, Labels.date.exact(lang), dateDisplay(r.epochDay), 26);
      case "cf:donor":
        return fieldCell(key, Labels.receivedShort.exact(lang), r.donorName, 26);
      case "cf:address":
        return address.trim() ? fieldCell(key, Labels.address.exact(lang), address, 26) : null;
      case "cf:amount":
        return fieldCell(key, Labels.amount.exact(lang), formatMoney(r.amountPaise), 26);
      case "cf:purpose": {
        const text = `${label(key, Labels.purposeShort.exact(lang))} :`;
        const px = size(key, 26);
        return {
          natural: full,
          draw: (l, r2, top) => {
            const after = top + pen.text(text, l, top, r2 - l, px, { italic: true, color: styleOf(design, key).color || theme.ink }) + 8;
            return pen.boxes(options, l, r2, after, 24);
          },
        };
      }
    }
    return null;
  };

  const GAP = 28;
  const COLUMN_GAP = 48;
  /** One row across [x0, x0 + colWidth], starting at [top]. Returns the next free top. */
  const drawRow = (row: string[], x0: number, colWidth: number, top: number): number => {
    const shown = row
      .map((key) => ({ key, c: cell(key) }))
      .filter((item): item is { key: string; c: Cell } => item.c !== null);
    if (!shown.length) return top;
    if (walls.length) {
      // First guess one line, then look again with the height the text really takes there.
      // Beside a photo only if the line still reads as one line; a long one goes below it.
      const oneLine = shown.reduce((sum, { c }) => sum + c.natural, 0);
      const least = Math.min(colWidth * 0.6, Math.max(260 * shown.length, oneLine));
      let room = around(x0, colWidth, top, 40, least);
      const each = room.w / shown.length;
      const tall = Math.max(...shown.map(({ key, c }) => measure(key, c, room.x, each, room.top)));
      room = around(x0, colWidth, top, tall, least);
      ({ x: x0, w: colWidth, top } = room);
    }
    const space = colWidth - GAP * (shown.length - 1);
    const wanted = shown.reduce((sum, item) => sum + item.c.natural, 0);
    // Spare width goes to every element but the last, so the last one ends flush right.
    const extra = shown.length > 1 ? (space - wanted) / (shown.length - 1) : 0;
    let x = x0;
    let bottom = top;
    shown.forEach(({ key, c }, i) => {
      const w =
        shown.length === 1
          ? space
          : wanted > space
            ? (space * c.natural) / wanted
            : c.natural + (i < shown.length - 1 ? extra : 0);
      bottom = Math.max(bottom, place(key, c, x, w, top));
      x += w + GAP;
    });
    return bottom + theme.rowGap + input.rowSpread;
  };

  const placed = design.free[input.columns === 2 ? "wide" : "tall"];
  if (placed) {
    // Hand-placed: each element where it was put, lowest layer first, overlaps allowed.
    const keys = [...HEADER, ...rows.flat()];
    const items = keys
      .filter((k) => placed[k])
      .map((key) => ({ key, c: elementCell(key), box: placed[key] }))
      .filter((i): i is { key: string; c: Cell; box: (typeof placed)[string] } => i.c !== null);
    // Make way for photos first, line by line from the top; a pushed line moves all that follow.
    const spots = new Map<string, { x: number; w: number; top: number }>();
    // The greeting lines were turned on after things were placed: move everything down below them.
    let shift = s.showInvocation && items.length ? Math.max(0, y - Math.min(...items.map((i) => i.box.y))) : 0;
    for (const line of [...new Set(items.map((i) => i.box.y))].sort((a, b) => a - b)) {
      let grow = 0;
      for (const { key, c, box } of items.filter((i) => i.box.y === line)) {
        const x = SHEET_LEFT + box.x;
        const top = box.y + shift;
        if (!walls.length) {
          spots.set(key, { x, w: box.w, top });
          continue;
        }
        const usual = measure(key, c, x, box.w, top);
        const room = around(x, box.w, top, usual, Math.min(c.natural, box.w * 0.6));
        spots.set(key, room);
        grow = Math.max(grow, room.top - top + measure(key, c, room.x, room.w, room.top) - usual);
      }
      shift += grow;
    }
    let bottom = y;
    for (const { key, c } of [...items].sort((a, b) => a.box.z - b.box.z)) {
      const spot = spots.get(key)!;
      bottom = Math.max(bottom, place(key, c, spot.x, spot.w, spot.top));
    }
    // Anything added since (a new field, a new line) goes underneath until it is moved.
    y = bottom + theme.rowGap;
    for (const key of keys.filter((k) => !placed[k])) {
      const c = elementCell(key);
      if (c) y = place(key, c, MAIN_LEFT, MAIN_RIGHT - MAIN_LEFT, y) + theme.rowGap;
    }
  } else {
    const head = (key: string, gapBefore: number) => {
      const c = headerCell(key);
      if (!c) return;
      const top = y + gapBefore;
      // Lines near the top step in from big corner designs, so they never sit on the mandir's name.
      const reach = theme.cornerStyle === "none" || top > 160
        ? 0
        : theme.cornerOffset + theme.cornerSize * (theme.cornerStyle === "vine" ? 2.7 : theme.cornerStyle === "fan" ? 1.8 : 1.15);
      const inset = Math.max(0, Math.min(200, TEAR + 2 + theme.borderInset + reach - MAIN_LEFT));
      const left = MAIN_LEFT + inset;
      const full = MAIN_RIGHT - MAIN_LEFT - inset * 2;
      const room = around(left, full, top, measure(key, c, left, full, top), 500);
      y = place(key, c, room.x, room.w, room.top);
    };
    head("mandir", 0);
    head("mandirAddress", 0);
    head("title", 18);
    y += 30;
    if (input.columns === 2) {
      // A wide page: the rows go into two columns side by side, so the receipt fills the sheet.
      const colWidth = (MAIN_RIGHT - MAIN_LEFT - COLUMN_GAP) / 2;
      const split = Math.ceil(rows.length / 2);
      let left = y;
      let right = y;
      rows.forEach((row, i) => {
        if (i < split) left = drawRow(row, MAIN_LEFT, colWidth, left);
        else right = drawRow(row, MAIN_LEFT + colWidth + COLUMN_GAP, colWidth, right);
      });
      y = Math.max(left, right);
    } else {
      for (const row of rows) y = drawRow(row, MAIN_LEFT, MAIN_RIGHT - MAIN_LEFT, y);
    }
  }

  if (r.editedAt) {
    y += pen.text(
      `${Labels.edited.exact(lang)}: ${dateDisplay(new Date(r.editedAt).getTime() / 86_400_000)}`,
      MAIN_LEFT, y, MAIN_RIGHT - MAIN_LEFT, 22,
    ) + 4;
  }
  if (say(s.footer).trim())
    y = heading("footer", say(s.footer), MAIN_LEFT, MAIN_RIGHT, y + 6, 28);

  // Photos over the text come last, so they cover it.
  // The office copy, in the left-hand panel, laid out from its own parts.
  let stubBottom = 0;
  if (counterfoil) {
    // Parts moved by hand sit where they were put; the rest follow each other from the top.
    const cfPlaced = design.free[input.columns === 2 ? "wide" : "tall"] ?? {};
    let cfTop = 34;
    for (const key of design.counterfoil.flat().filter((k) => !cfPlaced[k]))
      cfTop = drawRow([key], STUB_LEFT, STUB_RIGHT - STUB_LEFT, cfTop);
    stubBottom = cfTop;
    for (const key of design.counterfoil.flat().filter((k) => cfPlaced[k])) {
      const c = cfCell(key);
      const box = cfPlaced[key];
      if (c) stubBottom = Math.max(stubBottom, place(key, c, box.x, box.w, box.y));
    }
  }

  for (const p of design.photos.filter((p) => p.mode === "front")) drawPhoto(p);

  const photoBottom = Math.max(0, ...design.photos.map((p) => { const r = photoRect(p); return r ? r.y + r.h : 0; }));
  return Math.max(MIN_HEIGHT, y + 48, stubBottom + 40, photoBottom + 40);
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

/** Faint repeating background. */
export function drawPattern(
  ctx: CanvasRenderingContext2D,
  height: number,
  theme: Theme,
) {
  if (theme.pattern === "none") return;
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.strokeStyle = theme.accent;
  ctx.fillStyle = theme.accent;
  ctx.lineWidth = 2;
  const step = theme.pattern === "rings" ? 90 : 48;
  if (theme.pattern === "diagonal")
    for (let x = -height; x < W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, height);
      ctx.lineTo(x + height, 0);
      ctx.stroke();
    }
  for (let y = step / 2; y < height; y += step) {
    if (theme.pattern === "grid") ctx.fillRect(0, y, W, 2);
    for (let x = step / 2; x < W; x += step) {
      if (theme.pattern === "grid" && y === step / 2) ctx.fillRect(x, 0, 2, height);
      if (theme.pattern !== "dots" && theme.pattern !== "rings") continue;
      ctx.beginPath();
      ctx.arc(x, y, theme.pattern === "dots" ? 4 : 30, 0, Math.PI * 2);
      if (theme.pattern === "dots") ctx.fill();
      else ctx.stroke();
    }
  }
  ctx.restore();
}

type Pt = [number, number];

/** The outline of a box with the chosen corner shape, as points (curves are sampled). */
function outline(l: number, t: number, r: number, b: number, shape: Theme["borderShape"], size: number): Pt[] {
  const c = shape === "square" ? 0 : Math.min(size, (r - l) / 3, (b - t) / 3);
  const points: Pt[] = [];
  const arc = (cx: number, cy: number, from: number, to: number) => {
    for (let i = 0; i <= 16; i++) {
      const a = from + ((to - from) * i) / 16;
      points.push([cx + c * Math.cos(a), cy + c * Math.sin(a)]);
    }
  };
  // Each corner: its x and y, which way the box lies, and the angles of its two curve styles.
  const P = Math.PI;
  const corners = [
    { x: r, y: t, sx: -1, sy: 1, round: [-P / 2, 0], scoop: [P, P / 2], first: "x" },
    { x: r, y: b, sx: -1, sy: -1, round: [0, P / 2], scoop: [-P / 2, -P], first: "y" },
    { x: l, y: b, sx: 1, sy: -1, round: [P / 2, P], scoop: [0, -P / 2], first: "x" },
    { x: l, y: t, sx: 1, sy: 1, round: [P, P * 1.5], scoop: [P / 2, 0], first: "y" },
  ] as const;
  for (const k of corners) {
    const onX: Pt = [k.x + k.sx * c, k.y];
    const onY: Pt = [k.x, k.y + k.sy * c];
    const [start, end] = k.first === "x" ? [onX, onY] : [onY, onX];
    if (!c) points.push([k.x, k.y]);
    else if (shape === "round") arc(k.x + k.sx * c, k.y + k.sy * c, k.round[0], k.round[1]);
    else if (shape === "scoop") arc(k.x, k.y, k.scoop[0], k.scoop[1]);
    else if (shape === "step") points.push(start, [k.x + k.sx * c, k.y + k.sy * c], end);
    else points.push(start, end);
  }
  points.push(points[0]);
  return points;
}

/** Strokes a closed outline as a plain, dashed, beaded, wavy, zig-zag or scalloped line. */
function strokeOutline(ctx: CanvasRenderingContext2D, points: Pt[], style: Theme["borderLine"], width: number) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  /** The point [d] along the outline, with the direction pointing into the box. */
  const at = (d: number) => {
    let i = 0;
    while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const len = lengths[i] || 1;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    return { x: ax + ux * d, y: ay + uy * d, nx: -uy, ny: ux };
  };
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  if (style === "beads") {
    const count = Math.round(total / (width * 3.6));
    for (let i = 0; i < count; i++) {
      const p = at((i * total) / count);
      ctx.beginPath();
      ctx.arc(p.x, p.y, width * (i % 2 ? 0.6 : 1.3), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  ctx.beginPath();
  if (style === "wave" || style === "zigzag" || style === "scallop") {
    const waves = Math.max(1, Math.round(total / (style === "scallop" ? 30 : 36)));
    const step = 2;
    for (let d = 0; d <= total + step; d += step) {
      const along = Math.min(d, total);
      const phase = (along / total) * waves;
      const swing =
        style === "wave" ? Math.sin(phase * Math.PI * 2)
        : style === "zigzag" ? Math.abs(((phase % 1) * 4) - 2) - 1
        : Math.abs(Math.sin(phase * Math.PI)) * 2 - 1;
      const p = at(along);
      const push = swing * (width + 2.5);
      if (!d) ctx.moveTo(p.x + p.nx * push, p.y + p.ny * push);
      else ctx.lineTo(p.x + p.nx * push, p.y + p.ny * push);
    }
  } else {
    if (style === "dashed") ctx.setLineDash([18, 10]);
    if (style === "dotted") {
      ctx.setLineDash([0.1, width * 3]);
      ctx.lineCap = "round";
    }
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = "butt";
}

/** Designs that point somewhere: turned to face into the page. The rest always stand upright. */
const TURNS = ["lotus", "paisley", "leaf", "fleur", "swirl"];

/**
 * One ornament at (x, y), [s] big. [sx, sy] point from a corner into the box (for corner-hugging
 * designs); [angle] turns pointed designs to face inwards.
 */
export function ornament(
  ctx: CanvasRenderingContext2D,
  kind: Theme["cornerStyle"] | Theme["sideMark"],
  x: number,
  y: number,
  s: number,
  sx: number,
  sy: number,
  paper: string,
  angle = 0,
) {
  const colour = ctx.fillStyle;
  const circle = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  };
  const disc = (cx: number, cy: number, r: number) => {
    circle(cx, cy, r);
    ctx.fill();
  };
  const poly = (points: Pt[]) => {
    ctx.beginPath();
    points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
  };
  /** A pointed petal from (0, 0) towards angle [a] (0 = up). */
  const petal = (a: number, length: number, width: number, outline = false) => {
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(width, -length * 0.55, 0, -length);
    ctx.quadraticCurveTo(-width, -length * 0.55, 0, 0);
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = paper;
      ctx.lineWidth = Math.max(1, s / 14);
      ctx.stroke();
    }
    ctx.restore();
  };
  const full = Math.PI * 2;
  ctx.save();
  ctx.translate(x, y);
  if (TURNS.includes(kind)) ctx.rotate(angle);
  ctx.lineWidth = Math.max(2, Math.min(5, s / 5));
  ctx.lineCap = "round";
  switch (kind) {
    case "ring":
      circle(0, 0, s);
      ctx.stroke();
      break;
    case "dot":
      disc(0, 0, s);
      break;
    case "diamond":
      poly([[0, -s], [s, 0], [0, s], [-s, 0]]);
      ctx.fill();
      break;
    case "square":
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.fillRect(-s * 0.35, -s * 0.35, s * 0.7, s * 0.7);
      break;
    case "flower":
      for (let i = 0; i < 8; i++) {
        const a = (i * full) / 8;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62, s * 0.45, s * 0.22, a, 0, full);
        ctx.fill();
      }
      ctx.fillStyle = paper;
      disc(0, 0, s * 0.3);
      ctx.fillStyle = colour;
      disc(0, 0, s * 0.16);
      break;
    case "lotus":
      ctx.translate(0, s * 0.55);
      for (const [a, len] of [[-1.35, 1], [1.35, 1], [-0.75, 1.3], [0.75, 1.3], [0, 1.55]])
        petal(a, s * len, s * 0.45, true);
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.1);
      ctx.quadraticCurveTo(0, s * 0.55, s, s * 0.1);
      ctx.stroke();
      break;
    case "rose":
      disc(0, 0, s);
      ctx.strokeStyle = paper;
      ctx.lineWidth = Math.max(1.5, s / 9);
      for (let i = 0; i < 7; i++) {
        const r = s * (0.82 - i * 0.11);
        ctx.beginPath();
        ctx.arc((i % 2 ? 1 : -1) * s * 0.04, 0, r, i * 2.2, i * 2.2 + 3.4);
        ctx.stroke();
      }
      break;
    case "marigold":
      for (const [count, radius, dot] of [[14, 0.8, 0.22], [10, 0.5, 0.2], [6, 0.24, 0.17]]) {
        ctx.fillStyle = paper;
        disc(0, 0, s * radius);
        ctx.fillStyle = colour;
        for (let i = 0; i < count; i++) {
          const a = (i * full) / count;
          disc(Math.cos(a) * s * radius, Math.sin(a) * s * radius, s * dot);
        }
      }
      disc(0, 0, s * 0.14);
      break;
    case "mandala":
      for (let i = 0; i < 12; i++) petal((i * full) / 12, s, s * 0.22);
      ctx.fillStyle = paper;
      disc(0, 0, s * 0.52);
      ctx.fillStyle = colour;
      ctx.lineWidth = Math.max(1.5, s / 16);
      circle(0, 0, s * 0.52);
      ctx.stroke();
      for (let i = 0; i < 8; i++) petal((i * full) / 8, s * 0.45, s * 0.14);
      ctx.fillStyle = paper;
      disc(0, 0, s * 0.11);
      ctx.fillStyle = colour;
      for (let i = 0; i < 24; i++) {
        const a = (i * full) / 24;
        disc(Math.cos(a) * s * 1.15, Math.sin(a) * s * 1.15, s * 0.045);
      }
      break;
    case "sun":
      disc(0, 0, s * 0.45);
      for (let i = 0; i < 16; i++) {
        const a = (i * full) / 16;
        const out = i % 2 ? 0.85 : 1.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6);
        ctx.lineTo(Math.cos(a) * s * out, Math.sin(a) * s * out);
        ctx.stroke();
      }
      break;
    case "star":
      poly(Array.from({ length: 16 }, (_, i): Pt => {
        const a = (i * Math.PI) / 8;
        const r = i % 2 ? s * 0.42 : s;
        return [Math.cos(a) * r, Math.sin(a) * r];
      }));
      ctx.fill();
      break;
    case "leaf":
      ctx.translate(0, s * 0.45);
      for (const [a, len] of [[-0.95, 1.15], [0.95, 1.15], [0, 1.5]]) petal(a, s * len, s * 0.6, true);
      disc(0, 0, s * 0.18);
      break;
    case "paisley":
      ctx.beginPath();
      ctx.moveTo(s * 0.35, -s * 1.1);
      ctx.bezierCurveTo(-s * 0.2, -s * 1.05, -s, -s * 0.2, -s * 0.75, s * 0.45);
      ctx.bezierCurveTo(-s * 0.45, s * 1.15, s * 0.75, s * 0.95, s * 0.7, s * 0.15);
      ctx.bezierCurveTo(s * 0.65, -s * 0.45, -s * 0.05, -s * 0.6, s * 0.35, -s * 1.1);
      ctx.fill();
      ctx.fillStyle = paper;
      disc(-s * 0.05, s * 0.3, s * 0.34);
      ctx.fillStyle = colour;
      disc(-s * 0.05, s * 0.3, s * 0.17);
      break;
    case "swirl":
      for (const side of [-1, 1]) {
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = (i / 40) * Math.PI * 3;
          const r = s * 0.55 * (1 - i / 48);
          const px = side * (s * 0.55 - Math.cos(a) * r);
          const py = -Math.sin(a) * r;
          if (i) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
        }
        ctx.stroke();
      }
      disc(0, s * 0.45, s * 0.14);
      break;
    case "fleur":
      petal(0, s * 1.2, s * 0.55);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * s * 0.1, s * 0.15);
        ctx.bezierCurveTo(side * s * 0.2, -s * 0.9, side * s * 1.25, -s * 0.8, side * s * 0.95, -s * 0.1);
        ctx.bezierCurveTo(side * s * 0.8, -s * 0.55, side * s * 0.4, -s * 0.35, side * s * 0.1, s * 0.15);
        ctx.fill();
      }
      ctx.fillRect(-s * 0.55, s * 0.12, s * 1.1, s * 0.2);
      petal(Math.PI, s * 0.9, s * 0.28);
      break;
    case "diya":
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.15);
      ctx.quadraticCurveTo(-s * 0.55, s * 1.05, 0, s * 0.95);
      ctx.quadraticCurveTo(s * 0.55, s * 1.05, s, s * 0.15);
      ctx.quadraticCurveTo(0, s * 0.45, -s, s * 0.15);
      ctx.fill();
      ctx.translate(0, s * 0.18);
      petal(0, s * 1.2, s * 0.6);
      ctx.fillStyle = paper;
      petal(0, s * 0.55, s * 0.24);
      break;
    case "kalash":
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.15);
      ctx.bezierCurveTo(-s * 1.1, s * 0.2, -s * 0.75, s, 0, s);
      ctx.bezierCurveTo(s * 0.75, s, s * 1.1, s * 0.2, s * 0.35, -s * 0.15);
      ctx.fill();
      ctx.fillRect(-s * 0.55, -s * 0.3, s * 1.1, s * 0.17);
      ctx.translate(0, -s * 0.28);
      for (const a of [-1.2, -0.6, 0.6, 1.2]) petal(a, s * 0.7, s * 0.25);
      disc(0, -s * 0.4, s * 0.3);
      break;
    case "om":
      ctx.font = fontSpec(s * 2.3, true);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("ॐ", 0, 0);
      break;
    case "swastik":
      ctx.lineCap = "square";
      ctx.lineWidth = Math.max(2, s / 5);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -s * 0.9);
        ctx.lineTo(s * 0.9, -s * 0.9);
        ctx.stroke();
        disc(s * 0.45, -s * 0.45, s * 0.11);
        ctx.rotate(Math.PI / 2);
      }
      break;
    case "vine":
      // Drawn for the top-left corner, then mirrored into whichever corner this is.
      ctx.scale(sx, sy);
      for (const flip of [false, true]) {
        ctx.save();
        if (flip) ctx.transform(0, 1, 1, 0, 0, 0);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(s * 0.9, -s * 0.35, s * 1.5, s * 0.55, s * 2.6, 0);
        ctx.stroke();
        for (const [px, py, a] of [[s * 0.75, -s * 0.02, 2.4], [s * 1.45, s * 0.14, 0.6], [s * 2.05, s * 0.16, 2.5], [s * 2.6, 0, 1.6]]) {
          ctx.save();
          ctx.translate(px, py);
          petal(a, s * 0.55, s * 0.24);
          ctx.restore();
        }
        ctx.restore();
      }
      for (let i = 0; i < 6; i++) disc(s * 0.55 + Math.cos((i * full) / 6) * s * 0.26, s * 0.55 + Math.sin((i * full) / 6) * s * 0.26, s * 0.14);
      ctx.fillStyle = paper;
      disc(s * 0.55, s * 0.55, s * 0.13);
      break;
    case "fan":
      ctx.scale(sx, sy);
      for (const r of [0.55, 1.45, 1.75]) {
        ctx.beginPath();
        ctx.arc(0, 0, s * r, 0, Math.PI / 2);
        ctx.stroke();
      }
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55);
        ctx.lineTo(Math.cos(a) * s * 1.45, Math.sin(a) * s * 1.45);
        ctx.stroke();
      }
      for (let i = 0; i < 6; i++) {
        const a = ((i + 0.5) / 6) * (Math.PI / 2);
        disc(Math.cos(a) * s * 1.2, Math.sin(a) * s * 1.2, s * 0.09);
      }
      disc(s * 0.18, s * 0.18, s * 0.16);
      break;
    case "bracket":
      ctx.lineCap = "butt";
      ctx.lineWidth = Math.max(3, s / 7);
      ctx.beginPath();
      ctx.moveTo(0, sy * s * 1.6);
      ctx.lineTo(0, 0);
      ctx.lineTo(sx * s * 1.6, 0);
      ctx.moveTo(sx * s * 0.35, sy * s);
      ctx.lineTo(sx * s * 0.35, sy * s * 0.35);
      ctx.lineTo(sx * s, sy * s * 0.35);
      ctx.stroke();
      break;
    case "arc":
      ctx.scale(sx, sy);
      for (const r of [s * 1.6, s]) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI / 2);
        ctx.stroke();
      }
      disc(s * 0.42, s * 0.42, s * 0.18);
      break;
    case "notch":
      // Paper-coloured bite out of the edge, as on a ticket.
      ctx.fillStyle = paper;
      disc(0, 0, s);
      break;
  }
  ctx.restore();
}

/**
 * The border built from its parts, for both halves of the sheet. The office copy also gets the
 * dashed tear line between the halves.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  height: number,
  counterfoil: boolean,
  theme: Theme = DEFAULT_THEME,
) {
  ctx.save();
  const color = theme.borderColor || theme.accent;
  const inset = theme.borderInset;
  const t = 17 + inset;
  const b = height - 22 - inset;
  const spans: [number, number][] = [[TEAR + 2, W - 15]];
  if (counterfoil) spans.push([15, TEAR - 2]);
  for (const [left, right] of spans) {
    const l = left + inset;
    const r = right - inset;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (let i = 0; i < theme.borderLines; i++) {
      const d = i * theme.borderGap;
      strokeOutline(
        ctx,
        outline(l + d, t + d, r - d, b - d, theme.borderShape, theme.borderRadius),
        theme.borderLine,
        i ? theme.borderInnerWidth : theme.borderWidth,
      );
    }
    if (theme.sideMark !== "none")
      for (let i = 1; i <= theme.sideCount; i++) {
        const part = i / (theme.sideCount + 1);
        const x = l + (r - l) * part;
        const y = t + (b - t) * part;
        // Each mark faces into the page.
        for (const [px, py, angle] of [[x, t, Math.PI], [x, b, 0], [l, y, Math.PI / 2], [r, y, -Math.PI / 2]])
          ornament(ctx, theme.sideMark, px, py, theme.sideSize, 1, 1, theme.paper, angle);
      }
  }

  if (theme.cornerStyle !== "none") {
    const colour = theme.cornerColor || color;
    ctx.strokeStyle = colour;
    ctx.fillStyle = colour;
    const off = theme.cornerOffset;
    // Only the outer corners of the sheet: the tear line keeps its own.
    const left = (counterfoil ? 15 : TEAR + 2) + inset + off;
    const right = W - 15 - inset - off;
    for (const [x, sx] of [[left, 1], [right, -1]])
      for (const [y, sy] of [[t + off, 1], [b - off, -1]])
        ornament(ctx, theme.cornerStyle, x, y, theme.cornerSize, sx, sy, theme.paper, Math.atan2(sx, -sy));
  }

  if (counterfoil) {
    ctx.strokeStyle = theme.paper;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(TEAR, 0);
    ctx.lineTo(TEAR, height);
    ctx.stroke();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 9]);
    ctx.beginPath();
    ctx.moveTo(TEAR, 17);
    ctx.lineTo(TEAR, height - 22);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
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
