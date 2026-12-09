// Self-hosted fonts via next/font/local: Next copies the files, hashes them, and rewrites every
// @font-face url() relative to its own CSS chunk — the one thing a plain globals.css @font-face
// url("/fonts/...") gets wrong once the site is served from a GitHub Pages subpath (basePath).
import localFont from "next/font/local";

export const serifFont = localFont({
  src: [
    { path: "../public/fonts/noto-serif-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/noto-serif-700.woff2", weight: "700", style: "normal" },
    { path: "../public/fonts/noto-serif-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../public/fonts/noto-serif-700-italic.woff2", weight: "700", style: "italic" },
  ],
  variable: "--font-serif",
});

export const devanagariFont = localFont({
  src: [
    { path: "../public/fonts/noto-devanagari-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/noto-devanagari-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-devanagari",
});

export const bengaliFont = localFont({
  src: [
    { path: "../public/fonts/noto-bengali-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/noto-bengali-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-bengali",
});

/** The real, resolved @font-face family name (next/font/local's name, not our variable name). */
function primaryFamily(font: { style: { fontFamily: string } }): string {
  return font.style.fontFamily.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
}

export const SERIF_FAMILY = primaryFamily(serifFont);
export const DEVANAGARI_FAMILY = primaryFamily(devanagariFont);
export const BENGALI_FAMILY = primaryFamily(bengaliFont);

export const FONT_VARIABLES = `${serifFont.variable} ${devanagariFont.variable} ${bengaliFont.variable}`;
