"use client";
// Loads the bundled fonts once so <canvas> text (which needs a font already resolved, unlike
// normal DOM text) renders Devanagari and Bengali correctly everywhere, not just where the
// visitor's OS happens to have those scripts installed.

const FACES: { family: string; url: string; weight: string; style: string }[] = [
  { family: "Receipt Serif", url: "/fonts/noto-serif-400.woff2", weight: "400", style: "normal" },
  { family: "Receipt Serif", url: "/fonts/noto-serif-700.woff2", weight: "700", style: "normal" },
  { family: "Receipt Serif", url: "/fonts/noto-serif-400-italic.woff2", weight: "400", style: "italic" },
  { family: "Receipt Serif", url: "/fonts/noto-serif-700-italic.woff2", weight: "700", style: "italic" },
  { family: "Receipt Devanagari", url: "/fonts/noto-devanagari-400.woff2", weight: "400", style: "normal" },
  { family: "Receipt Devanagari", url: "/fonts/noto-devanagari-700.woff2", weight: "700", style: "normal" },
  { family: "Receipt Bengali", url: "/fonts/noto-bengali-400.woff2", weight: "400", style: "normal" },
  { family: "Receipt Bengali", url: "/fonts/noto-bengali-700.woff2", weight: "700", style: "normal" },
];

let loaded: Promise<void> | null = null;

/** Call once (and await) before drawing any receipt on a canvas. Safe to call many times. */
export function loadReceiptFonts(): Promise<void> {
  if (loaded) return loaded;
  loaded = Promise.all(
    FACES.map(async (f) => {
      const face = new FontFace(f.family, `url(${f.url})`, { weight: f.weight, style: f.style });
      await face.load();
      document.fonts.add(face);
    }),
  ).then(() => undefined);
  return loaded;
}

/** Font stack: Latin glyphs come from the serif face, Devanagari/Bengali glyphs fall back to those faces. */
export const FONT_STACK = '"Receipt Serif", "Receipt Devanagari", "Receipt Bengali", serif';

export function fontSpec(size: number, bold = false, italic = false): string {
  return `${italic ? "italic " : ""}${bold ? "700" : "400"} ${size}px ${FONT_STACK}`;
}
