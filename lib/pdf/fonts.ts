"use client";
// Same fonts the DOM uses (app/receiptFonts.ts, self-hosted via next/font/local), made ready for
// <canvas> drawing too. Canvas needs the font registered in document.fonts BEFORE the first paint
// call, which next/font/local's own preload does not guarantee the timing of — so we explicitly
// wait for every weight/style we actually draw with.
import { DEVANAGARI_FAMILY, BENGALI_FAMILY, SERIF_FAMILY } from "../../app/receiptFonts";

const COMBOS: [string, string][] = [
  [SERIF_FAMILY, "400"],
  [SERIF_FAMILY, "700"],
  [SERIF_FAMILY, "italic 400"],
  [SERIF_FAMILY, "italic 700"],
  [DEVANAGARI_FAMILY, "400"],
  [DEVANAGARI_FAMILY, "700"],
  [BENGALI_FAMILY, "400"],
  [BENGALI_FAMILY, "700"],
];

let loaded: Promise<void> | null = null;

/** Call once (and await) before drawing any receipt on a canvas. Safe to call many times. */
export function loadReceiptFonts(): Promise<void> {
  if (loaded) return loaded;
  loaded = Promise.all(COMBOS.map(([family, weight]) => document.fonts.load(`${weight} 16px "${family}"`, "अआঅক Aa"))).then(
    () => undefined,
  );
  return loaded;
}

/** Font stack: Latin glyphs come from the serif face, Devanagari/Bengali glyphs fall back to those faces. */
export const FONT_STACK = `"${SERIF_FAMILY}", "${DEVANAGARI_FAMILY}", "${BENGALI_FAMILY}", serif`;

export function fontSpec(size: number, bold = false, italic = false): string {
  return `${italic ? "italic " : ""}${bold ? "700" : "400"} ${size}px ${FONT_STACK}`;
}
