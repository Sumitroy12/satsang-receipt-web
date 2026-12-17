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
  drawPattern,
  drawReceipt,
  drawWatermark,
  Labels,
  Block,
} from "./receiptCanvas";
import { translateTexts, TranslationLanguage } from "./translate";
import { Photo, pagePoints, resolveDesign, resolveRows } from "../ui/layout";

/** Drawn at this multiple of the design-sheet units for a crisp raster image in the PDF. */
const RASTER_SCALE = 1.6;

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

type LoadedPhoto = { img: HTMLImageElement; w: number; h: number };

async function loadPhotos(settings: Settings, photos: Photo[]): Promise<Map<number, LoadedPhoto>> {
  const out = new Map<number, LoadedPhoto>();
  await Promise.all(
    photos
      .filter((p) => p.show)
      .map(async (p) => {
        // Slot 0 is the mandir photo (with the bundled default); slots 1 and 2 are the extras.
        const src =
          p.id === 0
            ? settings.templePhotoDataUrl ||
              `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/assets/deoghar-satsang-mandir.jpg`
            : settings.extraPhotos[p.id - 1];
        if (!src) return;
        try {
          const img = await loadImage(src);
          out.set(p.id, { img, w: img.naturalWidth, h: img.naturalHeight });
        } catch {
          // A broken picture is left off the receipt rather than failing the whole receipt.
        }
      }),
  );
  return out;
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
  /** The playground only needs the picture: skip making the PDF file (pdfBlob is then empty). */
  previewOnly?: boolean;
}

export interface BuiltReceipt {
  pdfBlob: Blob;
  /** The same page as a PNG data URL — <img> cannot render a PDF, so the Preview screen uses this. */
  previewPngUrl: string;
  /** Where each thing sits on the preview image, in the units of [width] x [height]. */
  blocks: Block[];
  width: number;
  height: number;
  /** Which set of hand placements this page uses. */
  shape: "tall" | "wide";
  /** The receipt's place on the page, as fractions of the page (x, y, w, h) and the page's shape. */
  page: { aspect: number; x: number; y: number; w: number; h: number };
}

/** Builds the receipt PDF (and a PNG for on-screen preview), ready to download or share. */
export async function buildReceiptPdf({
  data,
  settings,
  heads,
  counterfoil,
  previewOnly,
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
  const design = resolveDesign(settings.designs, lang);
  const [photoImages, signature, translations] = await Promise.all([
    loadPhotos(settings, design.photos),
    settings.showSignature ? loadSignature(settings) : Promise.resolve(null),
    lang !== "en"
      ? translateTexts(englishTextsNeeded(data, settings, heads, lang), lang)
      : Promise.resolve(new Map<string, string>()),
  ]);

  const cropped = counterfoil ? 0 : MAIN_CROP;
  const drawInputs = {
    rowSpread: 0,
    columns: 1 as 1 | 2,
    design,
    data,
    settings,
    heads,
    counterfoil,
    lang,
    translations,
    photoImages,
    signature: signature?.img ?? null,
    signatureSize: signature ? { w: signature.w, h: signature.h } : null,
  };

  const contentW = W - cropped;

  // Pass 1: measure. A tall scratch canvas; drawReceipt returns the real content height.
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = W;
  measureCanvas.height = 4000;
  const measureCtx = measureCanvas.getContext("2d")!;
  // A fixed page has a fixed shape. A wide (landscape) page gets the rows in two columns.
  const fixed = pagePoints(settings.page);
  const target = fixed.heightPt ? (fixed.heightPt / fixed.widthPt) * contentW : 0;
  drawInputs.columns = fixed.heightPt > 0 && fixed.widthPt / fixed.heightPt > 1.2 ? 2 : 1;
  let height = Math.max(MIN_HEIGHT, drawReceipt(measureCtx, drawInputs));
  // A shorter receipt is spread to fill the page height, rather than leaving bands of blank paper.
  if (target > height) {
    const rows = resolveRows(
      design.rows,
      data.receipt.custom.filter((c) => c.onPdf).map((c) => ({ key: `f:${c.fieldId}`, atSignature: c.atSignature })),
    ).length;
    drawInputs.rowSpread = (target - height) / Math.max(1, Math.ceil(rows / drawInputs.columns));
    height = Math.max(MIN_HEIGHT, drawReceipt(measureCtx, drawInputs), target);
  }

  // Pass 2: draw at full size, at RASTER_SCALE for a crisp embedded image.
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(W * RASTER_SCALE);
  canvas.height = Math.ceil(height * RASTER_SCALE);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = design.theme.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(RASTER_SCALE, RASTER_SCALE);
  drawPattern(ctx, height, design.theme);
  drawFrame(ctx, height, counterfoil, design.theme);
  const blocks: Block[] = [];
  drawReceipt(ctx, {
    ...drawInputs,
    onBlock: (b) => blocks.push({ ...b, x: b.x - cropped }),
  });
  if (data.receipt.status === "CANCELLED") {
    drawWatermark(ctx, W, height, Labels.cancelled.exact(lang));
  }

  // The donor copy only (right part) when there is no counterfoil, same as Android.
  const page = pagePoints(settings.page);
  let placeW: number;
  let placeH: number;
  let offX = 0;
  let offY = 0;
  let pageW = page.widthPt;
  let pageH: number;
  if (!page.heightPt) {
    // The page grows with the receipt: one page, no empty space.
    placeW = pageW;
    placeH = height * (pageW / contentW);
    pageH = placeH;
  } else {
    // A fixed sheet: the receipt is fitted in, centred, keeping its proportions.
    pageH = page.heightPt;
    const fit = Math.min(pageW / contentW, pageH / height);
    placeW = contentW * fit;
    placeH = height * fit;
    offX = (pageW - placeW) / 2;
    offY = (pageH - placeH) / 2;
  }

  const imageDataUrl = cropImage(canvas, cropped * RASTER_SCALE);
  const result = {
    previewPngUrl: imageDataUrl,
    blocks,
    width: W - cropped,
    height,
    shape: (drawInputs.columns === 2 ? "wide" : "tall") as "tall" | "wide",
    page: {
      aspect: pageW / pageH,
      x: offX / pageW,
      y: offY / pageH,
      w: placeW / pageW,
      h: placeH / pageH,
    },
  };
  if (previewOnly) return { ...result, pdfBlob: new Blob() };

  const pdf = new jsPDF({
    unit: "pt",
    format: [pageW, pageH],
    orientation: pageH >= pageW ? "portrait" : "landscape",
  });
  if (page.heightPt) {
    // Paper colour behind a fixed sheet, so the margins match the receipt.
    const hex = design.theme.paper.replace("#", "");
    pdf.setFillColor(parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16));
    pdf.rect(0, 0, pageW, pageH, "F");
  }
  // The bundled photo is CC BY-SA: credited in the file's properties, not printed on the receipt.
  if (photoImages.has(0) && !settings.templePhotoDataUrl)
    pdf.setProperties({
      subject:
        "Photo: Deoghar Satsang Ashram by MatirManush, CC BY-SA 4.0, https://commons.wikimedia.org/wiki/File:Deoghar_Satsang_Ashram.jpg",
    });
  pdf.addImage(imageDataUrl, "PNG", offX, offY, placeW, placeH, undefined, "FAST");
  return { ...result, pdfBlob: pdf.output("blob") };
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
