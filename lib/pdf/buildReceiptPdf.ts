"use client";
// Top-level: measure -> draw -> embed into a one-page PDF. Mirrors the Android app's
// ReceiptPdf.write() two-pass approach (measure the content's height, then draw at the real size).
import { jsPDF } from "jspdf";
import { Text3 } from "../core/lang";
import { Head, ReceiptWithItems, Settings } from "../data/types";
import { loadReceiptFonts } from "./fonts";
import {
  MAIN_CROP,
  MIN_HEIGHT,
  W,
  drawFrame,
  drawReceipt,
  drawWatermark,
  Labels,
} from "./receiptCanvas";
import { translateTexts, TranslationLanguage } from "./translate";

/** Drawn at this multiple of the design-sheet units for a crisp raster image in the PDF. */
const RASTER_SCALE = 1.6;

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

async function loadPortrait(
  settings: Settings,
): Promise<{ img: HTMLImageElement; w: number; h: number } | null> {
  const src =
    settings.templePhotoDataUrl ||
    `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/assets/deoghar-satsang-mandir.jpg`;
  try {
    const img = await loadImage(src);
    return { img, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

async function loadSignature(
  settings: Settings,
): Promise<{ img: HTMLImageElement; w: number; h: number } | null> {
  if (!settings.signatureDataUrl) return null;
  try {
    const img = await loadImage(settings.signatureDataUrl);
    return { img, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    return null;
  }
}

/** English phrases without a value in the selected receipt language. */
function englishTextsNeeded(
  data: ReceiptWithItems,
  settings: Settings,
  heads: Head[],
  lang: TranslationLanguage,
): string[] {
  const texts: string[] = [];
  const add = (t: Text3) => {
    if (!t.exact(lang) && t.en) texts.push(t.en);
  };
  add(settings.mandirName);
  add(settings.greeting);
  if (settings.showAddress) add(settings.address);
  add(settings.footer);
  for (const h of heads) add(new Text3(h.nameHi, h.nameBn, h.nameEn));
  for (const it of data.items) add(new Text3(it.nameHi, it.nameBn, it.nameEn));
  for (const c of data.receipt.custom) add(Text3.fromJSON(c.label));
  for (const text of [data.receipt.address, data.receipt.note])
    if (/^[\x20-\x7e\s]+$/.test(text) && /[A-Za-z]/.test(text))
      texts.push(text);
  return texts;
}

export interface BuildPdfOptions {
  data: ReceiptWithItems;
  settings: Settings;
  heads: Head[];
  counterfoil: boolean;
}

export interface BuiltReceipt {
  pdfBlob: Blob;
  /** The same page as a PNG data URL — <img> cannot render a PDF, so the Preview screen uses this. */
  previewPngUrl: string;
}

/** Builds the receipt PDF (and a PNG for on-screen preview), ready to download or share. */
export async function buildReceiptPdf({
  data,
  settings,
  heads,
  counterfoil,
}: BuildPdfOptions): Promise<BuiltReceipt> {
  if (
    data.receipt.mandirName &&
    data.receipt.mandirName !== settings.mandirName.en
  )
    settings = {
      ...settings,
      mandirName: new Text3("", "", data.receipt.mandirName),
    };
  await loadReceiptFonts();
  const lang = data.receipt.lang;
  const [portrait, signature, translations] = await Promise.all([
    settings.showPhoto ? loadPortrait(settings) : Promise.resolve(null),
    settings.showSignature ? loadSignature(settings) : Promise.resolve(null),
    lang !== "en"
      ? translateTexts(englishTextsNeeded(data, settings, heads, lang), lang)
      : Promise.resolve(new Map<string, string>()),
  ]);

  const cropped = counterfoil ? 0 : MAIN_CROP;
  const drawInputs = {
    data,
    settings,
    heads,
    counterfoil,
    lang,
    translations,
    portrait: portrait?.img ?? null,
    portraitSize: portrait ? { w: portrait.w, h: portrait.h } : null,
    signature: signature?.img ?? null,
    signatureSize: signature ? { w: signature.w, h: signature.h } : null,
  };

  // Pass 1: measure. A tall scratch canvas; drawReceipt returns the real content height.
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = W;
  measureCanvas.height = 4000;
  const measureCtx = measureCanvas.getContext("2d")!;
  const showPhotoCredit = Boolean(portrait && !settings.templePhotoDataUrl);
  const height =
    Math.max(MIN_HEIGHT, drawReceipt(measureCtx, drawInputs)) +
    (showPhotoCredit ? 26 : 0);

  // Pass 2: draw at full size, at RASTER_SCALE for a crisp embedded image.
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(W * RASTER_SCALE);
  canvas.height = Math.ceil(height * RASTER_SCALE);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FDF3E1";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(RASTER_SCALE, RASTER_SCALE);
  drawFrame(ctx, height, counterfoil);
  drawReceipt(ctx, drawInputs);
  if (showPhotoCredit) {
    ctx.save();
    ctx.font = "16px serif";
    ctx.fillStyle = "#76534a";
    ctx.fillText(
      "Deoghar photo: MatirManush · CC BY-SA 4.0",
      MAIN_CROP + 45,
      height - 36,
    );
    ctx.restore();
  }
  if (data.receipt.status === "CANCELLED") {
    drawWatermark(ctx, W, height, Labels.cancelled.exact(lang));
  }

  // Crop to the donor copy (right part only) when there is no counterfoil, same as Android.
  const pageWidthPt = settings.paperA6 ? 297 : 595;
  const scale = pageWidthPt / (W - cropped);
  const pageHeightPt = height * scale;

  const pdf = new jsPDF({
    unit: "pt",
    format: [pageWidthPt, pageHeightPt],
    orientation: pageHeightPt >= pageWidthPt ? "portrait" : "landscape",
  });
  const cropXPx = cropped * RASTER_SCALE;
  const imageDataUrl = cropImage(canvas, cropXPx);
  pdf.addImage(
    imageDataUrl,
    "PNG",
    0,
    0,
    pageWidthPt,
    pageHeightPt,
    undefined,
    "FAST",
  );
  if (showPhotoCredit) {
    const x = (MAIN_CROP + 45 - cropped) * scale;
    pdf.link(x, (height - 54) * scale, 210 * scale, 24 * scale, {
      url: "https://commons.wikimedia.org/wiki/File:Deoghar_Satsang_Ashram.jpg",
    });
    pdf.link(x + 210 * scale, (height - 54) * scale, 190 * scale, 24 * scale, {
      url: "https://creativecommons.org/licenses/by-sa/4.0/",
    });
  }
  return { pdfBlob: pdf.output("blob"), previewPngUrl: imageDataUrl };
}

/** Crops the left [cropXPx] pixels off the canvas (for the donor copy, which excludes the counterfoil). */
function cropImage(source: HTMLCanvasElement, cropXPx: number): string {
  if (cropXPx <= 0) return source.toDataURL("image/png");
  const out = document.createElement("canvas");
  out.width = source.width - Math.round(cropXPx);
  out.height = source.height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(source, -Math.round(cropXPx), 0);
  return out.toDataURL("image/png");
}
