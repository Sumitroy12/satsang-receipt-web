// Receipt design: which fields sit where, how they look, and what they are called, per language.
// Fields sit in rows that flow downwards, so long Hindi/Bengali text can never overlap a
// neighbour (the reason this is not free x/y positioning).
// Everything here is read back from shared settings, so it is all validated.
// No imports: layout.test.mjs runs this file directly with Node.

/** Built-in fields that can be placed. Extra fields are "f:<id>"; decorations "line:<n>" / "deco:<n>". */
export const BUILTIN_KEYS = [
  "no", "date", "donor", "address", "phone", "mode", "amount", "words",
  "purpose", "note", "ref", "collection", "sign",
] as const;

/** A receipt is not a receipt without these; they cannot be removed. */
export const REQUIRED_KEYS = ["no", "date", "donor", "amount"];

/** Header texts that can be resized or renamed but not moved. */
export const HEADER_KEYS = ["mandir", "mandirAddress", "title"];

const OTHER_KEY = /^(f|line|deco):\d{1,16}$/;
const LANGUAGES = ["en", "hi", "bn"] as const;
type Lang = (typeof LANGUAGES)[number];

/** Fixed ids of the extra fields that come with the default template. */
export const TEMPLATE_FIELD = { familyCode: 9001, eventTime: 9002, venue: 9003, generatedBy: 9004 };

export const DEFAULT_LAYOUT: string[][] = [
  ["no", "date", "f:9001"],
  ["donor"],
  ["address", "phone"],
  ["mode"],
  ["ref"],
  ["amount"],
  ["words"],
  ["purpose"],
  ["f:9002"],
  ["f:9003"],
  ["note"],
  ["f:9004"],
  ["sign"],
];

export const BORDER_LINES = ["solid", "dashed", "dotted", "beads", "wave", "zigzag", "scallop"] as const;
export const BORDER_SHAPES = ["chamfer", "square", "round", "scoop", "step"] as const;
/** Designs that work both on corners and along the sides. */
const ORNAMENTS = [
  "flower", "lotus", "rose", "marigold", "mandala", "sun", "star", "leaf", "paisley", "swirl",
  "fleur", "diya", "kalash", "om", "swastik", "ring", "dot", "diamond", "square",
] as const;
export const CORNER_STYLES = ["none", ...ORNAMENTS, "vine", "fan", "bracket", "arc"] as const;
export const SIDE_MARKS = ["none", ...ORNAMENTS, "notch"] as const;
export const LINE_STYLES = ["solid", "dashed", "dotted", "none"] as const;
export type LineStyle = (typeof LINE_STYLES)[number];
export const PATTERNS = ["none", "dots", "diagonal", "grid", "rings"] as const;

/** The border is built from independent parts, so they can be mixed freely. */
export interface Border {
  borderLine: (typeof BORDER_LINES)[number];
  borderShape: (typeof BORDER_SHAPES)[number];
  /** How big the cut, curve or step at each corner is. */
  borderRadius: number;
  /** 0 to 3 lines, one inside another, [borderGap] apart. */
  borderLines: number;
  borderGap: number;
  borderWidth: number;
  borderInnerWidth: number;
  /** Gap between the border and the page edge. */
  borderInset: number;
  /** "" follows the Lines colour. */
  borderColor: string;
  cornerStyle: (typeof CORNER_STYLES)[number];
  cornerSize: number;
  /** How far the corner ornament sits inwards from the corner. */
  cornerOffset: number;
  /** "" follows the border colour. */
  cornerColor: string;
  sideMark: (typeof SIDE_MARKS)[number];
  sideSize: number;
  /** How many marks along each side. */
  sideCount: number;
}

export const DEFAULT_BORDER: Border = {
  borderLine: "solid",
  borderShape: "chamfer",
  borderRadius: 22,
  borderLines: 1,
  borderGap: 11,
  borderWidth: 4,
  borderInnerWidth: 2.5,
  borderInset: 0,
  borderColor: "",
  cornerStyle: "ring",
  cornerSize: 7,
  cornerOffset: 5,
  cornerColor: "",
  sideMark: "none",
  sideSize: 9,
  sideCount: 1,
};

type Look = Partial<Border>;
const preset = (o: Look): Look => ({
  borderLine: "solid", borderShape: "chamfer", borderRadius: 22, borderLines: 1, borderGap: 11,
  borderWidth: 4, borderInnerWidth: 2.5, cornerStyle: "ring", cornerSize: 7, cornerOffset: 5, sideMark: "none", sideCount: 1, ...o,
});
/** One-tap starting points; every part can be changed afterwards. */
export const BORDER_PRESETS: Record<string, Look> = {
  classic: preset({}),
  simple: preset({ borderShape: "square", cornerStyle: "none" }),
  rounded: preset({ borderShape: "round", borderRadius: 30, cornerStyle: "none" }),
  double: preset({ borderShape: "square", borderLines: 2, cornerStyle: "none" }),
  ornate: preset({ borderLines: 2, borderGap: 12, borderInnerWidth: 2, sideMark: "diamond" }),
  stamp: preset({ borderShape: "round", borderRadius: 26, borderLines: 2, borderGap: 12, borderWidth: 9, cornerStyle: "none" }),
  temple: preset({ borderShape: "scoop", borderRadius: 34, borderLines: 2, cornerStyle: "flower", cornerSize: 13, cornerOffset: 14, sideMark: "flower" }),
  royal: preset({ borderShape: "step", borderRadius: 24, borderLines: 3, borderGap: 9, borderWidth: 3, borderInnerWidth: 1.5, cornerStyle: "diamond", cornerSize: 9, cornerOffset: 10 }),
  pearls: preset({ borderLine: "beads", borderShape: "round", cornerStyle: "none" }),
  lace: preset({ borderLine: "scallop", borderShape: "square", borderWidth: 2.5, borderLines: 2, borderGap: 14, cornerStyle: "dot", cornerOffset: 0 }),
  wave: preset({ borderLine: "wave", borderShape: "square", borderWidth: 3, cornerStyle: "none" }),
  dashed: preset({ borderLine: "dashed", borderShape: "square", cornerStyle: "none" }),
  dotted: preset({ borderLine: "dotted", borderShape: "square", cornerStyle: "none" }),
  ticket: preset({ borderLine: "dashed", borderShape: "square", cornerStyle: "none", sideMark: "notch", sideSize: 11 }),
  lotus: preset({ borderShape: "scoop", borderRadius: 40, borderLines: 2, cornerStyle: "lotus", cornerSize: 24, cornerOffset: 24, sideMark: "lotus", sideSize: 13 }),
  marigold: preset({ borderShape: "square", borderLines: 2, borderGap: 16, borderWidth: 3, cornerStyle: "marigold", cornerSize: 22, cornerOffset: 8, sideMark: "marigold", sideSize: 8, sideCount: 7 }),
  vines: preset({ borderShape: "square", borderLines: 2, borderGap: 9, borderWidth: 3, borderInnerWidth: 1.5, cornerStyle: "vine", cornerSize: 34, cornerOffset: 16, sideMark: "leaf", sideSize: 9 }),
  mandala: preset({ borderShape: "round", borderRadius: 30, cornerStyle: "mandala", cornerSize: 30, cornerOffset: 8, sideMark: "diamond", sideSize: 8, sideCount: 3 }),
  corners: preset({ borderLines: 0, cornerStyle: "bracket", cornerSize: 34, cornerOffset: 0 }),
  none: preset({ borderLines: 0, cornerStyle: "none" }),
};

export interface Theme extends Border {
  paper: string;
  ink: string;
  accent: string;
  line: (typeof LINE_STYLES)[number];
  lineWidth: number;
  pattern: (typeof PATTERNS)[number];
  /** Multiplies every text size on the receipt. */
  fontScale: number;
  /** Vertical space between rows, in design units. */
  rowGap: number;
}

export const DEFAULT_THEME: Theme = {
  paper: "#FDF3E1",
  ink: "#4A0F1A",
  accent: "#861622",
  line: "solid",
  lineWidth: 2.5,
  pattern: "none",
  fontScale: 1,
  rowGap: 12,
  ...DEFAULT_BORDER,
};

export const ALIGNS = ["left", "center", "right"] as const;
export const UNDERLINE_CHOICES = ["theme", ...LINE_STYLES] as const;

/**
 * How one element looks, on top of the theme. Empty or default values mean "as the theme says".
 * Any element of the receipt can have one: fields, headings, lines, the amount box, the signature.
 */
export interface ElementStyle {
  /** Text or line colour; "" = the theme's text colour (headings: the accent). */
  color: string;
  bold: boolean;
  italic: boolean;
  /** "" = the element's own default (headings centred, fields left). */
  align: "" | (typeof ALIGNS)[number];
  /** Size multiplier, 0.6 to 1.8. */
  size: number;
  /** Underline or line style; "theme" = the theme's Field underline. */
  underline: (typeof UNDERLINE_CHOICES)[number];
  /** "" = the Lines colour. */
  underlineColor: string;
  /** Thickness; 0 = the theme's thickness. */
  underlineWidth: number;
  /** 0.1 to 1. */
  opacity: number;
  /** Line spacing as a multiple of the text size. */
  lineHeight: number;
  /** true: long text goes to the next line. false: it stays on one line, shrinking to fit. */
  wrap: boolean;
  /** Kept in the design but not printed. Ignored for required fields. */
  hidden: boolean;
  /** Cannot be dragged or resized by accident. */
  locked: boolean;
  /** The design used by a "pattern" divider. */
  ornament: (typeof SIDE_MARKS)[number];
}

export const DEFAULT_ELEMENT_STYLE: ElementStyle = {
  color: "",
  bold: false,
  italic: false,
  align: "",
  size: 1,
  underline: "theme",
  underlineColor: "",
  underlineWidth: 0,
  opacity: 1,
  lineHeight: 1.25,
  wrap: true,
  hidden: false,
  locked: false,
  ornament: "diamond",
};

export type StyleMap = Record<string, Partial<ElementStyle>>;

const HEX = /^#[0-9a-f]{6}$/i;

function cleanStyle(o: Record<string, unknown>): Partial<ElementStyle> {
  const out: Partial<ElementStyle> = {};
  const colour = (v: unknown, allowEmpty: boolean) =>
    typeof v === "string" && (allowEmpty && v === "" ? true : HEX.test(v)) ? v : undefined;
  const color = colour(o.color, true);
  if (color !== undefined) out.color = color;
  if (typeof o.bold === "boolean") out.bold = o.bold;
  if (typeof o.italic === "boolean") out.italic = o.italic;
  if (o.align === "" || ALIGNS.includes(o.align as never)) out.align = o.align as ElementStyle["align"];
  if (typeof o.size === "number") out.size = between(o.size, 0.6, 1.8, 1);
  if (UNDERLINE_CHOICES.includes(o.underline as never)) out.underline = o.underline as ElementStyle["underline"];
  const underlineColor = colour(o.underlineColor, true);
  if (underlineColor !== undefined) out.underlineColor = underlineColor;
  if (typeof o.underlineWidth === "number") out.underlineWidth = between(o.underlineWidth, 0, 6, 0);
  if (typeof o.opacity === "number") out.opacity = between(o.opacity, 0.1, 1, 1);
  if (typeof o.lineHeight === "number") out.lineHeight = between(o.lineHeight, 0.8, 2.5, 1.25);
  if (typeof o.wrap === "boolean") out.wrap = o.wrap;
  if (typeof o.hidden === "boolean") out.hidden = o.hidden;
  if (typeof o.locked === "boolean") out.locked = o.locked;
  if (SIDE_MARKS.includes(o.ornament as never)) out.ornament = o.ornament as ElementStyle["ornament"];
  return out;
}

/** Keeps only valid, non-default looks. Older designs had plain sizes; those become sizes. */
export function cleanStyles(value: unknown, legacySizes?: unknown): StyleMap {
  const out: StyleMap = {};
  for (const [key, look] of Object.entries(record(value)).slice(0, 300)) {
    const clean = cleanStyle(record(look));
    if (Object.keys(clean).length) out[key] = clean;
  }
  for (const [key, size] of Object.entries(record(legacySizes)).slice(0, 200))
    if (!out[key] && typeof size === "number" && size >= 0.6 && size <= 1.8) out[key] = { size };
  return out;
}

export function styleOf(design: Pick<Design, "styles">, key: string): ElementStyle {
  return { ...DEFAULT_ELEMENT_STYLE, ...(design.styles[key] ?? {}) };
}

/** The office copy's parts. Each can be moved, restyled, hidden like any other element. */
export const CF_KEYS = [
  "cf:greeting", "cf:thakur", "cf:mandir", "cf:title", "cf:no", "cf:date",
  "cf:donor", "cf:address", "cf:amount", "cf:purpose",
] as const;
export const DEFAULT_COUNTERFOIL: string[][] = CF_KEYS.map((k) => [k]);

/** Keeps known parts only, each once, in the order saved; any missing part is added at the end. */
export function cleanCounterfoil(value: unknown): string[][] {
  if (!Array.isArray(value)) return DEFAULT_COUNTERFOIL.map((r) => [...r]);
  const seen = new Set<string>();
  const rows: string[][] = [];
  for (const row of value.slice(0, 60)) {
    for (const k of Array.isArray(row) ? row : [row]) {
      if (typeof k === "string" && (CF_KEYS as readonly string[]).includes(k) && !seen.has(k)) {
        seen.add(k);
        rows.push([k]);
      }
    }
  }
  for (const k of CF_KEYS) if (!seen.has(k)) rows.push([k]);
  return rows;
}

/** Width of the donor copy in design units. */
export const SHEET_WIDTH = 1322;
/** Slot 0 is the mandir photo; slots 1 and 2 are extra photos. */
export const PHOTO_SLOTS = 3;

export const PHOTO_MODES = ["behind", "wrap", "front"] as const;
export type PhotoMode = (typeof PHOTO_MODES)[number];

/** A photo on the receipt. Position and width are in receipt design units. */
export interface Photo {
  id: number;
  show: boolean;
  x: number;
  y: number;
  w: number;
  opacity: number;
  /** "behind": watermark under the text. "wrap": the text moves out of its way. "front": over the text. */
  mode: PhotoMode;
}

/** Accepts the list, or the older single photo object (then it is slot 0). Never returns an empty list. */
export function cleanPhotos(value: unknown): Photo[] {
  const list: unknown[] = Array.isArray(value) ? value : [value];
  const out: Photo[] = [];
  for (const raw of list.slice(0, PHOTO_SLOTS)) {
    const o = record(raw);
    const id = Number.isInteger(o.id) && (o.id as number) >= 0 && (o.id as number) < PHOTO_SLOTS ? (o.id as number) : out.length;
    if (out.some((p) => p.id === id)) continue;
    out.push({
      id,
      show: o.show === true,
      x: between(o.x, 0, SHEET_WIDTH - 80, 40),
      y: between(o.y, 0, 3000, 40),
      w: between(o.w, 80, SHEET_WIDTH, 240),
      opacity: between(o.opacity, 0.05, 1, 1),
      // Designs saved before modes: a solid photo makes room for itself, a faint one is a watermark.
      mode: PHOTO_MODES.includes(o.mode as PhotoMode)
        ? (o.mode as PhotoMode)
        : o.front === true ? "front" : between(o.opacity, 0.05, 1, 1) > 0.5 ? "wrap" : "behind",
    });
  }
  if (!out.length) out.push({ id: 0, show: false, x: 40, y: 40, w: 240, opacity: 1, mode: "wrap" });
  return out;
}

/** Where an element was put by hand, in design units. Higher z is drawn on top. */
export interface Placed {
  x: number;
  y: number;
  w: number;
  z: number;
}
/** Hand placements are kept apart for tall pages and wide (landscape) pages. */
export type Shape = "tall" | "wide";
export type FreeLayout = Partial<Record<Shape, Record<string, Placed>>>;

export function cleanFree(value: unknown): FreeLayout {
  const out: FreeLayout = {};
  for (const shape of ["tall", "wide"] as const) {
    const boxes: Record<string, Placed> = {};
    for (const [key, raw] of Object.entries(record(record(value)[shape])).slice(0, 200)) {
      const o = record(raw);
      if (typeof o.x !== "number" || typeof o.y !== "number" || typeof o.w !== "number") continue;
      boxes[key] = {
        x: between(o.x, 0, SHEET_WIDTH, 0),
        y: between(o.y, 0, 4000, 0),
        w: between(o.w, 60, SHEET_WIDTH, 300),
        z: between(o.z, -1000, 1000, 0),
      };
    }
    if (Object.keys(boxes).length) out[shape] = boxes;
  }
  return out;
}

export interface Design {
  rows: string[][];
  theme: Theme;
  /** Per-element look: colour, weight, alignment, size, underline, opacity. See ElementStyle. */
  styles: StyleMap;
  /** Renamed labels, in this design's own language only. */
  labels: Record<string, string>;
  photos: Photo[];
  /** Empty = the rows arrange everything automatically. */
  free: FreeLayout;
  /** The office copy (counterfoil): its parts, top to bottom. */
  counterfoil: string[][];
  /** Hindi/Bengali only: keep the English layout and look, keep own labels. */
  follow?: boolean;
}

/** English is the base; Hindi and Bengali follow it unless they were customised. */
export type Designs = Partial<Record<Lang, Design>>;

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function between(v: unknown, low: number, high: number, fallback: number): number {
  return typeof v === "number" && v >= low && v <= high ? v : fallback;
}

/** Designs saved with one "border" style name become the matching parts. */
function cleanBorder(o: Record<string, unknown>): Border {
  const old = o.borderLine === undefined && typeof o.border === "string" ? BORDER_PRESETS[o.border] : undefined;
  const v: Record<string, unknown> = old
    ? { ...o, ...old, borderWidth: o.borderWidth ?? old.borderWidth, borderRadius: o.borderRadius || old.borderRadius, ...(o.cornerMarks === false ? { cornerStyle: "none" } : {}) }
    : o;
  const d = DEFAULT_BORDER;
  const pick = <T extends string>(x: unknown, list: readonly T[], fallback: T) =>
    list.includes(x as T) ? (x as T) : fallback;
  const color = (x: unknown) => (typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : "");
  return {
    borderLine: pick(v.borderLine, BORDER_LINES, d.borderLine),
    borderShape: pick(v.borderShape, BORDER_SHAPES, d.borderShape),
    borderRadius: between(v.borderRadius, 0, 120, d.borderRadius),
    borderLines: Math.round(between(v.borderLines, 0, 3, d.borderLines)),
    borderGap: between(v.borderGap, 4, 40, d.borderGap),
    borderWidth: between(v.borderWidth, 1, 14, d.borderWidth),
    borderInnerWidth: between(v.borderInnerWidth, 0.5, 10, d.borderInnerWidth),
    borderInset: between(v.borderInset, 0, 80, d.borderInset),
    borderColor: color(v.borderColor),
    cornerStyle: pick(v.cornerStyle, CORNER_STYLES, d.cornerStyle),
    cornerSize: between(v.cornerSize, 3, 120, d.cornerSize),
    cornerOffset: between(v.cornerOffset, -20, 160, d.cornerOffset),
    cornerColor: color(v.cornerColor),
    sideMark: pick(v.sideMark, SIDE_MARKS, d.sideMark),
    sideSize: between(v.sideSize, 3, 80, d.sideSize),
    sideCount: Math.round(between(v.sideCount, 1, 12, d.sideCount)),
  };
}

export function cleanTheme(value: unknown): Theme {
  const o = record(value);
  const color = (v: unknown, fallback: string) =>
    typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T) =>
    list.includes(v as T) ? (v as T) : fallback;
  return {
    paper: color(o.paper, DEFAULT_THEME.paper),
    ink: color(o.ink, DEFAULT_THEME.ink),
    accent: color(o.accent, DEFAULT_THEME.accent),
    ...cleanBorder(o),
    line: pick(o.line, LINE_STYLES, DEFAULT_THEME.line),
    lineWidth: between(o.lineWidth, 1, 6, DEFAULT_THEME.lineWidth),
    pattern: pick(o.pattern, PATTERNS, DEFAULT_THEME.pattern),
    fontScale: between(o.fontScale, 0.6, 1.4, 1),
    rowGap: between(o.rowGap, 0, 40, DEFAULT_THEME.rowGap),
  };
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Known keys only, no repeats, required fields present. */
export function cleanLayout(value: unknown): string[][] {
  if (!Array.isArray(value)) return DEFAULT_LAYOUT.map((r) => [...r]);
  const seen = new Set<string>();
  const rows: string[][] = [];
  for (const row of value.slice(0, 100)) {
    const keys = (Array.isArray(row) ? row : [row]).filter((k): k is string => {
      if (typeof k !== "string" || seen.has(k)) return false;
      if (!(BUILTIN_KEYS as readonly string[]).includes(k) && !OTHER_KEY.test(k)) return false;
      seen.add(k);
      return true;
    });
    if (keys.length) rows.push(keys);
  }
  for (const key of REQUIRED_KEYS) if (!seen.has(key)) rows.push([key]);
  return rows;
}

export function cleanDesign(value: unknown): Design {
  const o = record(value);
  const labels: Record<string, string> = {};
  for (const [k, v] of Object.entries(record(o.labels)).slice(0, 200))
    if (typeof v === "string" && v.trim()) labels[k] = v.slice(0, 120);
  return { rows: cleanLayout(o.rows), theme: cleanTheme(o.theme), styles: cleanStyles(o.styles, o.sizes), labels, photos: cleanPhotos(o.photos ?? o.photo), free: cleanFree(o.free), counterfoil: cleanCounterfoil(o.counterfoil), follow: o.follow === true };
}

export function cleanDesigns(value: unknown): Designs {
  const o = record(value);
  const out: Designs = {};
  for (const lang of LANGUAGES) if (o[lang]) out[lang] = cleanDesign(o[lang]);
  return out;
}

/** The design to print for one language. Labels never leak across languages. */
export function resolveDesign(designs: Designs, lang: Lang): Design {
  const own = designs[lang];
  const base = (own && !own.follow ? own : designs.en) ?? cleanDesign(undefined);
  return { ...base, labels: own?.labels ?? {}, follow: lang !== "en" && (own?.follow ?? !own) };
}

/**
 * The saved rows plus any extra field they do not mention yet (a field added after the design was
 * saved), placed above the signature, or beside it when [atSignature].
 */
export function resolveRows(layout: unknown, extras: { key: string; atSignature?: boolean }[]): string[][] {
  const rows = cleanLayout(layout);
  const placed = new Set(rows.flat());
  for (const { key, atSignature } of extras) {
    if (placed.has(key)) continue;
    placed.add(key);
    const sign = rows.findIndex((r) => r.includes("sign"));
    if (sign < 0) rows.push([key]);
    else if (atSignature) rows[sign].unshift(key);
    else rows.splice(sign, 0, [key]);
  }
  return rows;
}

export function removeKey(rows: string[][], key: string): string[][] {
  if (REQUIRED_KEYS.includes(key)) return rows;
  return rows.map((r) => r.filter((k) => k !== key)).filter((r) => r.length);
}

/**
 * Whether an element is on the receipt: it is in the layout (or an extra field the layout adds) and not
 * hidden. The entry form follows this, so what is typed is what is printed.
 */
export function isShown(design: Design, key: string, extras: { key: string; atSignature?: boolean }[]): boolean {
  return resolveRows(design.rows, extras).flat().includes(key) && !styleOf(design, key).hidden;
}

/** The sheet the receipt is printed on. Auto = the receipt's own height on an A4-wide page (the old default). */
export const PAGE_PRESETS = {
  auto: { label: "Auto", widthMm: 210, heightMm: 0 },
  a6: { label: "A6", widthMm: 105, heightMm: 148 },
  a5: { label: "A5", widthMm: 148, heightMm: 210 },
  a4: { label: "A4", widthMm: 210, heightMm: 297 },
  letter: { label: "Letter", widthMm: 216, heightMm: 279 },
  roll80: { label: "80 mm roll", widthMm: 80, heightMm: 0 },
  custom: { label: "Custom", widthMm: 210, heightMm: 0 },
} as const;
export type PageKind = keyof typeof PAGE_PRESETS;

export interface PageSize {
  preset: PageKind;
  widthMm: number;
  /** 0 = the page grows with the receipt. */
  heightMm: number;
  landscape: boolean;
}

export const DEFAULT_PAGE: PageSize = { preset: "auto", widthMm: 210, heightMm: 0, landscape: false };

/** Older settings had one "A6" switch; it becomes the A6 preset. */
export function cleanPage(value: unknown, legacyA6?: unknown): PageSize {
  const o = record(value);
  const kinds = Object.keys(PAGE_PRESETS);
  if (typeof o.preset !== "string" || !kinds.includes(o.preset))
    return legacyA6 === true ? { preset: "a6", widthMm: 105, heightMm: 148, landscape: false } : { ...DEFAULT_PAGE };
  const preset = o.preset as PageKind;
  const landscape = o.landscape === true;
  if (preset !== "custom") {
    const p = PAGE_PRESETS[preset];
    return { preset, widthMm: p.widthMm, heightMm: p.heightMm, landscape };
  }
  return {
    preset,
    widthMm: between(o.widthMm, 40, 420, 210),
    heightMm: o.heightMm === 0 ? 0 : between(o.heightMm, 40, 420, 297),
    landscape,
  };
}

/** Page size in points (72 per inch). heightPt 0 = the page grows with the receipt. */
export function pagePoints(page: PageSize): { widthPt: number; heightPt: number } {
  const pt = (mm: number) => (mm * 72) / 25.4;
  const w = pt(page.widthMm);
  if (!page.heightMm) return { widthPt: w, heightPt: 0 };
  const h = pt(page.heightMm);
  return page.landscape ? { widthPt: h, heightPt: w } : { widthPt: w, heightPt: h };
}

