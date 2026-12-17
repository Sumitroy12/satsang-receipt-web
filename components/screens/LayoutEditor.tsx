"use client";
// Receipt playground, a full-screen editor: the receipt is always on screen, everything is changed
// on it or beside it. The picture is the real receipt renderer, so what you see is what gets sent.
// Desktop: add/layers on the left, properties on the right. Phone: tool bar and bottom sheet.
import { useEffect, useMemo, useRef, useState } from "react";
import { LANGS, LangCode, Text3, langLabel } from "../../lib/core/lang";
import { fieldLabel, FieldDef, FieldType, headName, ReceiptWithItems } from "../../lib/data/types";
import { deleteFieldRow, saveField } from "../../lib/data/db";
import { buildReceiptPdf, BuiltReceipt } from "../../lib/pdf/buildReceiptPdf";
import { Block, Labels, ornament } from "../../lib/pdf/receiptCanvas";
import {
  ALIGNS, TEMPLATE_FIELD, BORDER_LINES, BORDER_PRESETS, BORDER_SHAPES, CORNER_STYLES, SIDE_MARKS, cleanPage, PAGE_PRESETS, PageKind, PageSize, BUILTIN_KEYS, contrast, Design, Designs, ElementStyle, LINE_STYLES, Placed,
  PATTERNS, PHOTO_MODES, PhotoMode, removeKey, REQUIRED_KEYS, resolveDesign, resolveRows, SHEET_WIDTH, styleOf, Theme,
  UNDERLINE_CHOICES, CF_KEYS,
} from "../../lib/ui/layout";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import TemplePhotoSettings from "../TemplePhotoSettings";

const BUILTIN_LABEL: Record<string, Text3> = {
  no: Labels.no, date: Labels.date, donor: Labels.received, address: Labels.address,
  phone: Labels.phone, mode: Labels.mode, amount: Labels.amount, words: Labels.words,
  purpose: Labels.purpose, note: Labels.note, ref: Labels.ref,
  collection: Labels.collection, sign: Labels.sign, title: Labels.title,
};
const CF_NAME: Record<string, string> = {
  "cf:greeting": "Counterfoil: greeting", "cf:thakur": "Counterfoil: Thakur line", "cf:mandir": "Counterfoil: mandir name",
  "cf:title": "Counterfoil: title", "cf:no": "Counterfoil: receipt no.", "cf:date": "Counterfoil: date",
  "cf:donor": "Counterfoil: received from", "cf:address": "Counterfoil: address", "cf:amount": "Counterfoil: amount",
  "cf:purpose": "Counterfoil: purpose",
};
const HEADER_NAME: Record<string, string> = { mandir: "Mandir name", mandirAddress: "Mandir address", title: "Title", "photo:0": "Photo" };

const PRESETS: [string, Pick<Theme, "paper" | "ink" | "accent">][] = [
  ["Sindoor", { paper: "#FDF3E1", ink: "#4A0F1A", accent: "#861622" }],
  ["Neel", { paper: "#F4F7FB", ink: "#10223F", accent: "#1F4A8A" }],
  ["Tulsi", { paper: "#F5F8EE", ink: "#1C2F14", accent: "#2F5D23" }],
  ["Genda", { paper: "#FFF8E6", ink: "#402300", accent: "#9A4D00" }],
  ["Black & white", { paper: "#FFFFFF", ink: "#111111", accent: "#111111" }],
];

type Tool = "add" | "layers" | "item" | "style" | "photo" | "page" | null;
type Point = { x: number; y: number };
/** What the finger or mouse is doing on the canvas. */
type Gesture =
  | { kind: "press"; key: string | null; at: Point; scroll: Point }
  | { kind: "pan"; at: Point; scroll: Point }
  | { kind: "move"; key: string; at: Point }
  | { kind: "resize"; at: Point; corner: Corner; from: Box }
  | { kind: "width"; key: string; at: Point; from: Box; side: -1 | 1 }
  | { kind: "pinch"; distance: number; zoom: number; from: Box; photo: boolean; key: string | null };

/** Which photo corner is being pulled: -1 left/top, 1 right/bottom. */
type Corner = [-1 | 1, -1 | 1];
const CORNERS: Corner[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
type Box = { x: number; y: number; w: number };
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const MAX_ZOOM = 4;
/** Elements that also have an on/off switch in Settings: that switch is the single truth. */
const SETTING_FLAG: Record<string, "showAddress" | "showWords" | "showSignature" | undefined> = {
  mandirAddress: "showAddress",
  words: "showWords",
  sign: "showSignature",
};

export default function LayoutEditor() {
  const { settings, updateSettings, heads, fields, refreshFields, back, setMessage } = useStore();
  const ui = settings.uiLang;
  const [lang, setLang] = useState<LangCode>("en");
  const [history, setHistory] = useState<{ stack: Designs[]; index: number }>({ stack: [settings.designs], index: 0 });
  const designs = history.stack[history.index];
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number } | null>(null);
  /** Lines shown while a dragged element snaps to another one, in receipt units. */
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  /** True while a size is being changed, to show the number beside the box. */
  const [resizing, setResizing] = useState(false);
  /** The "new or edit field" form, open in the playground. */
  const [fieldForm, setFieldForm] = useState<FieldDraft | null>(null);
  /** Show the office copy (left panel) in the preview, as the printed sheet has it. */
  const [showCf, setShowCf] = useState(true);
  const [built, setBuilt] = useState<BuiltReceipt | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedIndex, setSavedIndex] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastEdit = useRef({ tag: "", at: 0 });
  const lastTap = useRef(0);
  const nextRender = useRef<(() => Promise<void>) | null>(null);
  const rendering = useRef(false);

  const design = resolveDesign(designs, lang);
  const photo = design.photos.find((p) => p.id === 0) ?? { id: 0, show: false, x: 40, y: 40, w: 240, opacity: 1, mode: "wrap" as const };
  const extras = fields.filter((f) => f.active && f.onPdf);
  const rows = resolveRows(design.rows, extras.map((f) => ({ key: `f:${f.id}`, atSignature: f.atSignature })));
  const dirty = history.index !== savedIndex;

  // ---- history ----
  /** Repeated changes of the same thing (a slider being dragged) count as one undo step. */
  function push(next: Designs, tag = "") {
    // A whole drag is one step, however long it pauses.
    const merge = tag !== "" && tag === lastEdit.current.tag && (gesture.current !== null || Date.now() - lastEdit.current.at < 800);
    lastEdit.current = { tag, at: Date.now() };
    setHistory((h) => {
      const keep = h.stack.slice(0, merge && h.index > 0 ? h.index : h.index + 1).slice(-60);
      return { stack: [...keep, next], index: keep.length };
    });
  }
  const step = (by: number) => {
    lastEdit.current.tag = "";
    setHistory((h) => ({ ...h, index: clamp(h.index + by, 0, h.stack.length - 1) }));
  };

  /** Changes layout or look. A Hindi/Bengali design that was following English becomes its own. */
  function change(patch: Partial<Design>, tag?: string) {
    push({ ...designs, [lang]: { ...design, rows, follow: false, ...patch } }, tag && `${lang}:${tag}`);
  }
  function rename(key: string, value: string) {
    const labels = { ...design.labels };
    if (value.trim()) labels[key] = value;
    else delete labels[key];
    const own = designs[lang];
    const base = own && !own.follow ? own : { ...design, rows };
    push({ ...designs, [lang]: { ...base, follow: design.follow && lang !== "en", labels } }, `${lang}:name:${key}`);
  }
  const theme = (patch: Partial<Theme>, tag?: string) => change({ theme: { ...design.theme, ...patch } }, tag);
  const setPhoto = (patch: Partial<typeof photo>, tag?: string) =>
    change({ photos: [{ ...photo, ...patch }, ...design.photos.filter((p) => p.id !== 0)] }, tag);
  /** A watermark is faint and the other two are solid: switching mode sets a sensible strength. */
  const setMode = (mode: PhotoMode) =>
    setPhoto({ mode, opacity: mode === "behind" ? Math.min(photo.opacity, 0.12) : photo.opacity > 0.5 ? photo.opacity : 1 });
  /** Paper size, applied at once. Picking a preset also sets its size. */
  const setPage = (patch: Partial<PageSize>) => {
    const next = patch.preset && patch.preset !== "custom"
      ? { ...patch, widthMm: PAGE_PRESETS[patch.preset].widthMm, heightMm: PAGE_PRESETS[patch.preset].heightMm }
      : patch;
    void updateSettings((s) => ({ ...s, page: cleanPage({ ...s.page, ...next }) }));
  };
  /** Changes how one element looks. Only the fields that are set are stored. */
  const patchStyle = (key: string, patch: Partial<ElementStyle>, tag?: string) =>
    change({ styles: { ...design.styles, [key]: { ...design.styles[key], ...patch } } }, tag && `style:${key}:${tag}`);
  /** Same rules as Settings → Fields: English name needed, Hindi and Bengali optional. */
  const blankField = (): FieldDraft => ({
    id: 0, labelHi: "", labelBn: "", labelEn: "", type: "TEXT", options: "", required: false, onPdf: true, atSignature: false,
  });
  const editField = (f: FieldDef): FieldDraft => ({
    id: f.id, labelHi: f.labelHi, labelBn: f.labelBn, labelEn: f.labelEn, type: f.type, options: f.options,
    required: f.required, onPdf: f.onPdf, atSignature: f.atSignature,
  });
  async function saveFieldForm() {
    if (!fieldForm || !fieldForm.labelEn.trim()) return;
    const existing = fields.find((f) => f.id === fieldForm.id);
    const id = await saveField({
      ...fieldForm,
      labelHi: fieldForm.labelHi.trim(), labelBn: fieldForm.labelBn.trim(), labelEn: fieldForm.labelEn.trim(),
      sort: existing?.sort ?? fields.length, active: true,
    });
    await refreshFields();
    // A new field starts on this receipt, after the last row; the layout keeps its place afterwards.
    if (!existing) change({ rows: [...rows, [`f:${id}`]] });
    setFieldForm(null);
    setSelected(`f:${id}`);
  }
  /** Switching a field on or off is kept for every receipt, as in Settings → Fields. */
  async function setFieldOn(f: FieldDef, active: boolean) {
    await saveField({ ...f, active });
    await refreshFields();
    if (active) change({ rows: [...rows, [`f:${f.id}`]] });
    else setSelected(null);
  }
  const resetStyle = (key: string) => {
    const next = { ...design.styles };
    delete next[key];
    change({ styles: next });
  };

  function nameOf(key: string): string {
    if (design.labels[key]) return design.labels[key];
    if (CF_NAME[key]) return CF_NAME[key];
    if (BUILTIN_LABEL[key]) return BUILTIN_LABEL[key].get(lang);
    if (HEADER_NAME[key]) return HEADER_NAME[key];
    if (key.startsWith("line:")) return "Divider line";
    if (key.startsWith("deco:")) return "Diamond pattern";
    const field = fields.find((f) => `f:${f.id}` === key);
    return field ? fieldLabel(field).get(lang) : key;
  }

  function select(key: string | null) {
    setSelected(key);
    setTool(key ? (key === "photo:0" ? "photo" : "item") : null);
  }

  // ---- what can be done with an element ----
  const isHidden = (key: string) => {
    if (key === "photo:0") return !photo.show;
    const flag = SETTING_FLAG[key];
    return styleOf(design, key).hidden || (flag !== undefined && !settings[flag]);
  };
  function setHidden(key: string, hide: boolean) {
    const flag = SETTING_FLAG[key];
    if (!flag) return patchStyle(key, { hidden: hide });
    // The same switch as in Settings, so both screens always agree. Applied at once.
    void updateSettings((s) => ({ ...s, [flag]: !hide }));
    if (!hide && styleOf(design, key).hidden) patchStyle(key, { hidden: false });
  }
  const isLocked = (key: string) => key !== "photo:0" && styleOf(design, key).locked;
  const isExtra = (key: string) => key.startsWith("line:") || key.startsWith("deco:");
  const canHide = (key: string) => !REQUIRED_KEYS.includes(key) && key !== "mandir" && key !== "photo:0";
  const canDelete = (key: string) =>
    !key.startsWith("cf:") && !REQUIRED_KEYS.includes(key) && !SETTING_FLAG[key] && !["mandir", "title"].includes(key);
  /** A field the mandir made itself; the four template ones can only be switched off. */
  const ownField = (key: string) => fields.find((f) => `f:${f.id}` === key);
  async function remove(key: string) {
    if (!canDelete(key)) return;
    if (key === "photo:0") {
      setPhoto({ show: false });
      return select(null);
    }
    const field = ownField(key);
    if (field && (Object.values(TEMPLATE_FIELD) as number[]).includes(field.id)) return setFieldOn(field, false);
    if (field) {
      if (!window.confirm(`Delete the field "${nameOf(key)}" for good? Old receipts keep what was written in it.`)) return;
      try {
        await deleteFieldRow(field.id);
        await refreshFields();
      } catch (e) {
        console.error(e);
        return setMessage(Str.failed);
      }
    }
    const styles = { ...design.styles };
    delete styles[key];
    const free = { ...design.free };
    for (const k of ["tall", "wide"] as const)
      if (free[k]?.[key]) free[k] = Object.fromEntries(Object.entries(free[k]!).filter(([id]) => id !== key));
    change({ rows: removeKey(rows, key), styles, free });
    select(null);
  }
  function duplicate(key: string) {
    if (!isExtra(key)) return;
    const copy = `${key.split(":")[0]}:${Date.now()}`;
    const at = rows.findIndex((r) => r.includes(key));
    const from = placed?.[key];
    change({
      rows: [...rows.slice(0, at + 1), [copy], ...rows.slice(at + 1)],
      styles: { ...design.styles, [copy]: { ...design.styles[key], locked: false } },
      ...(from ? { free: { ...design.free, [shape]: { ...placed, [copy]: { ...from, y: from.y + 36 } } } } : {}),
    });
    select(copy);
  }
  /** Auto layout: moves the line up or down the receipt. Hand layout: one layer forward or back. */
  function shift(key: string, by: -1 | 1) {
    if (key.startsWith("cf:")) {
      const order = design.counterfoil.flat();
      const i = order.indexOf(key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      return change({ counterfoil: order.map((k) => [k]) });
    }
    if (placed) {
      const all = boxes();
      const order = Object.keys(all).sort((a, b) => all[a].z - all[b].z);
      const i = order.indexOf(key);
      const j = i - by;
      if (i < 0 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      order.forEach((k, z) => (all[k] = { ...all[k], z }));
      return change({ free: { ...design.free, [shape]: all } });
    }
    const i = rows.findIndex((r) => r.includes(key));
    if (i < 0) return;
    const next = rows.map((r) => [...r]);
    if (next[i].length > 1) {
      next[i] = next[i].filter((k) => k !== key);
      next.splice(by < 0 ? i : i + 1, 0, [key]);
    } else {
      const j = i + by;
      if (j < 0 || j >= next.length) return;
      [next[i], next[j]] = [next[j], next[i]];
    }
    change({ rows: next });
  }
  const hidden = BUILTIN_KEYS.filter((k) => !rows.flat().includes(k));
  const add = (key: string) => {
    change({ rows: [...rows, [key]] });
    select(key);
  };

  // ---- preview with sample values ----
  const sample = useMemo<ReceiptWithItems>(() => {
    const pick = (en: string, hi: string, bn: string) => ({ en, hi, bn })[lang];
    return {
      receipt: {
        id: 0, fy: "2026-27", seq: 1, receiptNo: "141226001",
        epochDay: Math.floor(Date.UTC(2026, 11, 14) / 86_400_000),
        donorName: pick("Dinanath Mukherjee", "दीनानाथ मुखर्जी", "দীননাথ মুখার্জি"),
        phone: "919876543210", amountPaise: 1000100, payMode: "CASH", refNo: "UPI-000123",
        note: pick("Received by Google Pay", "गूगल पे से प्राप्त", "গুগল পে-তে প্রাপ্ত"),
        status: "ACTIVE", cancelReason: "", sendState: "NOT_SENT", createdAt: 0, sentAt: null,
        custom: extras.map((f) => ({
          fieldId: f.id, label: { hi: f.labelHi, bn: f.labelBn, en: f.labelEn },
          value: pick("Sample value", "नमूना जानकारी", "নমুনা তথ্য"),
          onPdf: true, atSignature: f.atSignature,
        })),
        lang, address: pick("Krishna Nagar, Chandrapur", "कृष्णा नगर, चंद्रपुर", "কৃষ্ণ নগর, চন্দ্রপুর"),
        history: [], editedAt: null,
      },
      items: heads.filter((h) => h.active).slice(0, 1).map((h) => ({
        headId: h.id, nameHi: h.nameHi, nameBn: h.nameBn, nameEn: h.nameEn || headName(h).get("en"), amountPaise: 1000100,
      })),
    };
  }, [lang, fields, heads]); // eslint-disable-line react-hooks/exhaustive-deps

  // One render at a time, always of the newest design: the picture keeps up while dragging and
  // text is re-laid-out for real instead of an old picture being stretched.
  useEffect(() => {
    nextRender.current = () =>
      buildReceiptPdf({ data: sample, settings: { ...settings, designs }, heads, counterfoil: showCf, previewOnly: true })
        .then((result) => {
          setBuilt(result);
          if (!nextRender.current && !gesture.current) setDrag(null);
        })
        .catch((e) => {
          console.error(e);
          setMessage(Str.pdfFailed);
        });
    if (rendering.current) return;
    rendering.current = true;
    void (async () => {
      while (nextRender.current) {
        const job = nextRender.current;
        nextRender.current = null;
        await job();
      }
      rendering.current = false;
    })();
  }, [sample, designs, settings, heads, setMessage, showCf]);

  // ---- canvas geometry ----
  const blocks = built?.blocks ?? [];
  const shape = built?.shape ?? "tall";
  const placed = design.free[shape];
  /** Every element's box as it is now. Saving these is what switches to hand placement. */
  function boxes(): Record<string, Placed> {
    const out: Record<string, Placed> = {};
    blocks.filter((b) => !b.key.startsWith("photo")).forEach((b) => {
      out[b.key] = placed?.[b.key] ?? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), z: 0 };
    });
    return { ...placed, ...out };
  }
  function setBox(key: string, patch: Partial<Placed>, tag?: string) {
    const all = boxes();
    if (!all[key]) return;
    change({ free: { ...design.free, [shape]: { ...all, [key]: { ...all[key], ...patch } } } }, tag && `box:${key}:${tag}`);
  }
  function autoArrange() {
    const free = { ...design.free };
    delete free[shape];
    change({ free });
  }
  function layer(key: string, front: boolean) {
    const zs = Object.values(boxes()).map((b) => b.z);
    setBox(key, { z: front ? Math.max(...zs) + 1 : Math.min(...zs) - 1 });
  }
  const nudge = (dx: number, dy: number) => {
    const box = selected && !isLocked(selected) ? boxes()[selected] : undefined;
    if (box) setBox(selected!, { x: clamp(box.x + dx, 0, SHEET_WIDTH - 40), y: Math.max(0, box.y + dy) }, "nudge");
  };
  /** Moves [b] by a drag, pulled onto the page centre or another element's edge when close. */
  function snap(b: Block, dx: number, dy: number, scale: number) {
    const near = 6 * scale;
    let x = clamp(b.x + dx * scale, 0, SHEET_WIDTH - 40);
    let y = Math.max(0, b.y + dy * scale);
    const found: { x?: number; y?: number } = {};
    const others = blocks.filter((o) => o.key !== b.key && !o.key.startsWith("photo"));
    const xs: [number, number][] = [[SHEET_WIDTH / 2 - b.w / 2, SHEET_WIDTH / 2]];
    const ys: [number, number][] = [];
    for (const o of others) {
      xs.push([o.x, o.x], [o.x + o.w - b.w, o.x + o.w]);
      ys.push([o.y, o.y], [o.y + o.h, o.y + o.h]);
    }
    const hx = xs.find(([to]) => Math.abs(x - to) < near);
    const hy = ys.find(([to]) => Math.abs(y - to) < near);
    if (hx) [x, found.x] = hx;
    if (hy) [y, found.y] = hy;
    return { x: Math.round(x), y: Math.round(y), found };
  }
  /** Screen point to receipt units. */
  function toSheet(p: Point) {
    const box = sheet.current!.getBoundingClientRect();
    const scale = built!.width / box.width;
    return { x: (p.x - box.left) * scale, y: (p.y - box.top) * scale, scale };
  }
  /** Lines are thin on a phone, so a near miss still picks the closest one. */
  function hit(p: Point): Block | null {
    if (!built) return null;
    const { x, y, scale } = toSheet(p);
    const inside = (b: Block) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const photoBlock = blocks.find((b) => b.key === "photo:0");
    const onTop = selected === "photo:0" || photo.mode === "front";
    if (onTop && photoBlock && inside(photoBlock)) return photoBlock;
    // With overlaps, the one already picked wins; otherwise the one drawn last (on top).
    const picked = blocks.find((b) => b.key === selected && inside(b));
    if (picked) return picked;
    const exact = [...blocks].reverse().find((b) => b.key !== "photo:0" && inside(b));
    if (exact) return exact;
    if (photoBlock && inside(photoBlock)) return photoBlock;
    const near = blocks
      .filter((b) => b.key !== "photo:0" && x >= b.x && x <= b.x + b.w)
      .map((b) => ({ b, gap: Math.max(b.y - y, y - b.y - b.h) / scale }))
      .sort((a, b) => a.gap - b.gap)[0];
    return near && near.gap < 14 ? near.b : null;
  }
  // ---- gestures (mouse and touch) ----
  /** The photo at a new width, keeping the corner opposite [corner] where it was. */
  function resized(from: Box, width: number, [sx, sy]: Corner): Box {
    const drawn = blocks.find((b) => b.key === "photo:0");
    const ratio = drawn ? drawn.h / drawn.w : 1;
    const room = sx > 0 ? SHEET_WIDTH - from.x : from.x + from.w;
    const w = Math.round(clamp(width, 80, room));
    return {
      w,
      x: Math.round(sx > 0 ? from.x : from.x + from.w - w),
      y: Math.round(Math.max(0, sy > 0 ? from.y : from.y + (from.w - w) * ratio)),
    };
  }
  /** An element at a new width; the edge opposite [side] stays put. */
  function widen(key: string, from: Box, width: number, side: -1 | 1) {
    const room = side > 0 ? SHEET_WIDTH - 45 - from.x : from.x + from.w;
    const w = Math.round(clamp(width, 120, Math.max(120, room)));
    setBox(key, { w, x: side > 0 ? from.x : Math.max(0, from.x + from.w - w) }, "width");
  }
  const boxFrom = (key: string): Box => boxes()[key] ?? { x: 0, y: 0, w: 300 };
  function setZoomAt(next: number) {
    setZoom(Math.round(clamp(next, 1, MAX_ZOOM) * 100) / 100);
  }
  function startMove(key: string, p: Point) {
    gesture.current = { kind: "move", key, at: p };
    setDrag({ key, dx: 0, dy: 0 });
    // Not select(): opening the bottom sheet now would slide the receipt from under the finger.
    setSelected(key);
    navigator.vibrate?.(15);
  }
  function onPointerDown(e: React.PointerEvent) {
    if (!built || (e.pointerType === "mouse" && e.button !== 0)) return;
    const p = { x: e.clientX, y: e.clientY };
    if (!pointers.current.size) lastEdit.current.tag = "";
    pointers.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    clearTimeout(hold.current);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      setDrag(null);
      setGuides({});
      const onWidth = selected !== null && selected !== "photo:0";
      gesture.current = {
        kind: "pinch",
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        zoom,
        from: selected === "photo:0" || !onWidth ? photo : boxFrom(selected),
        photo: selected === "photo:0",
        key: onWidth ? selected : null,
      };
      return;
    }
    const side = (e.target as HTMLElement).dataset.side;
    if (side !== undefined && selected && selected !== "photo:0" && !isLocked(selected)) {
      gesture.current = { kind: "width", key: selected, at: p, from: boxFrom(selected), side: side === "-1" ? -1 : 1 };
      setResizing(true);
      return;
    }
    const corner = (e.target as HTMLElement).dataset.corner;
    if (corner !== undefined) {
      gesture.current = { kind: "resize", at: p, corner: CORNERS[Number(corner)], from: photo };
      setResizing(true);
      return;
    }
    const block = hit(p);
    const scroll = { x: stage.current!.scrollLeft, y: stage.current!.scrollTop };
    gesture.current = { kind: "press", key: block?.key ?? null, at: p, scroll };
    // A finger must hold still to pick something up, otherwise it is scrolling the canvas.
    if (block && !isLocked(block.key) && e.pointerType !== "mouse" && selected !== block.key)
      hold.current = setTimeout(() => startMove(block.key, p), 350);
  }
  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || !pointers.current.has(e.pointerId)) return;
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / g.distance;
      if (g.photo) setPhoto(resized(g.from, g.from.w * ratio, [1, 1]), "photo-w");
      else if (g.key) widen(g.key, g.from, g.from.w * ratio, 1);
      else setZoomAt(g.zoom * ratio);
      return;
    }
    if (g.kind === "width") {
      widen(g.key, g.from, g.from.w + (p.x - g.at.x) * toSheet(p).scale * g.side, g.side);
      return;
    }
    if (g.kind === "resize") {
      setPhoto(resized(g.from, g.from.w + (p.x - g.at.x) * toSheet(p).scale * g.corner[0], g.corner), "photo-w");
      return;
    }
    const dx = p.x - g.at.x;
    const dy = p.y - g.at.y;
    if (g.kind === "press") {
      if (Math.hypot(dx, dy) < 6) return;
      clearTimeout(hold.current);
      const block = blocks.find((b) => b.key === g.key);
      if (block && !isLocked(block.key) && (e.pointerType === "mouse" || selected === g.key)) startMove(g.key!, g.at);
      else gesture.current = { kind: "pan", at: g.at, scroll: g.scroll };
      return;
    }
    if (g.kind === "pan") {
      stage.current!.scrollLeft = g.scroll.x - dx;
      stage.current!.scrollTop = g.scroll.y - dy;
      return;
    }
    const block = blocks.find((b) => b.key === g.key);
    if (!block || g.key === "photo:0") {
      setDrag({ key: g.key, dx, dy });
      return;
    }
    const { scale } = toSheet(p);
    const to = snap(block, dx, dy, scale);
    setDrag({ key: g.key, dx: (to.x - block.x) / scale, dy: (to.y - block.y) / scale });
    setGuides(to.found);
  }
  function onPointerUp(e: React.PointerEvent) {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    clearTimeout(hold.current);
    if (!g) return;
    gesture.current = null;
    const p = { x: e.clientX, y: e.clientY };
    const cancelled = e.type === "pointercancel";
    if (g.kind === "press" && !cancelled) {
      // Double tap on a touch screen zooms in and back, as in a photo viewer.
      const double = e.pointerType === "touch" && Date.now() - lastTap.current < 300;
      lastTap.current = double ? 0 : Date.now();
      if (double) setZoom((z) => (z > 1 ? 1 : 2.4));
      select(g.key);
    }
    setResizing(false);
    if (g.kind !== "move") return;
    setGuides({});
    const dx = p.x - g.at.x;
    const dy = p.y - g.at.y;
    const moved = !cancelled && Math.hypot(dx, dy) >= 6;
    if (moved && g.key === "photo:0") {
      const { scale } = toSheet(p);
      setPhoto({
        x: Math.round(clamp(photo.x + dx * scale, 0, SHEET_WIDTH - photo.w)),
        y: Math.round(clamp(photo.y + dy * scale, 0, built!.height - 80)),
      });
      return; // the dragged picture stays put until the new render arrives
    }
    const block = blocks.find((b) => b.key === g.key);
    if (moved && block) {
      const to = snap(block, dx, dy, toSheet(p).scale);
      // Near the right edge the box narrows (down to what its text needs), then stops: never off the page.
      const edge = SHEET_WIDTH - 45;
      const w = Math.round(Math.max(Math.min(block.natural ?? block.w, block.w), Math.min(block.w, edge - to.x)));
      setBox(g.key, { x: Math.max(0, Math.min(to.x, edge - w)), y: to.y, w });
    } else setDrag(null);
  }

  // ---- keyboard, wheel zoom, leaving ----
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof Element && e.target.closest("input, select, textarea")) return;
      const combo = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const run =
        combo && key === "z" ? () => step(e.shiftKey ? 1 : -1)
        : combo && key === "y" ? () => step(1)
        : e.key === "Escape" ? () => select(null)
        : (e.key === "Delete" || e.key === "Backspace") && selected ? () => void remove(selected)
        : e.key === "ArrowUp" && selected ? () => nudge(0, e.shiftKey ? -20 : -2)
        : e.key === "ArrowDown" && selected ? () => nudge(0, e.shiftKey ? 20 : 2)
        : e.key === "ArrowLeft" && selected ? () => nudge(e.shiftKey ? -20 : -2, 0)
        : e.key === "ArrowRight" && selected ? () => nudge(e.shiftKey ? 20 : 2, 0)
        : null;
      if (!run) return;
      e.preventDefault();
      run();
    }
    const beforeUnload = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 1, MAX_ZOOM));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  function close() {
    if (!dirty || window.confirm("Leave without saving your changes?")) back();
  }
  async function save() {
    setSaving(true);
    try {
      await updateSettings((s) => ({ ...s, designs }));
      setSavedIndex(history.index);
      back();
    } catch (e) {
      console.error(e);
      setMessage(Str.failed);
    } finally {
      setSaving(false);
    }
  }

  // ---- drawing ----
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  function boxStyle(b: Block): React.CSSProperties {
    const style: React.CSSProperties = {
      left: pct(b.x, built!.width), top: pct(b.y, built!.height),
      width: pct(b.w, built!.width), height: pct(b.h, built!.height),
    };
    // What is being moved is shown as its own piece of the picture, following the pointer.
    if (drag?.key === b.key) {
      style.backgroundImage = `url(${built!.previewPngUrl})`;
      style.backgroundSize = `${(built!.width / b.w) * 100}% ${(built!.height / b.h) * 100}%`;
      style.backgroundPosition = `${(b.x / Math.max(1, built!.width - b.w)) * 100}% ${(b.y / Math.max(1, built!.height - b.h)) * 100}%`;
      style.transform = `translate(${drag.dx}px, ${drag.dy}px)`;
    }
    return style;
  }

  const section = (name: Exclude<Tool, null>) => `ed-section ${tool === name ? "open" : ""}`;
  const sheetHead = (title: string) => (
    <div className="ed-section-head">
      <strong>{title}</strong>
      <button className="ed-done" onClick={() => setTool(null)}>Done</button>
    </div>
  );
  const box = selected && built ? boxes()[selected] : undefined;
  // Hand layout lists the top layer first, as in a photo editor; auto layout lists top of page first.
  const listed = ["mandir", "mandirAddress", "title", ...rows.flat(), ...(photo.show ? ["photo:0"] : []), ...(showCf ? design.counterfoil.flat() : [])].filter(
    (k) => !k.startsWith("f:") || extras.some((f) => `f:${f.id}` === k),
  );
  const layerKeys = placed ? [...listed].sort((a, b) => (placed[b]?.z ?? 0) - (placed[a]?.z ?? 0)) : listed;
  const unreadable =
    contrast(design.theme.ink, design.theme.paper) < 4.5 || contrast(design.theme.accent, design.theme.paper) < 3;

  return (
    <div className={`ed ${selected === "photo:0" ? "picked-photo" : selected ? "picked-item" : ""}`} role="dialog" aria-modal="true" aria-label={Str.receiptLayout.get(ui)}>
      <header className="ed-top">
        <button className="ed-btn" onClick={close} aria-label="Close">✕</button>
        <div className="ed-langs" role="group" aria-label="Receipt language">
          {LANGS.map((l) => (
            <button key={l} className={`ed-btn ${lang === l ? "on" : ""}`} aria-pressed={lang === l}
              onClick={() => { lastEdit.current.tag = ""; setLang(l); }}>
              {langLabel(l)}
            </button>
          ))}
        </div>
        <div className="ed-actions">
          <button className="ed-btn" disabled={history.index === 0} onClick={() => step(-1)} aria-label="Undo" title="Undo (Ctrl+Z)">↶</button>
          <button className="ed-btn" disabled={history.index >= history.stack.length - 1} onClick={() => step(1)} aria-label="Redo" title="Redo (Ctrl+Y)">↷</button>
          <span className="ed-zoom">
            <button className="ed-btn" onClick={() => setZoomAt(zoom / 1.3)} aria-label="Zoom out">−</button>
            <button className="ed-btn" onClick={() => setZoom(1)} title="Fit">{Math.round(zoom * 100)}%</button>
            <button className="ed-btn" onClick={() => setZoomAt(zoom * 1.3)} aria-label="Zoom in">+</button>
          </span>
          <button className="ed-btn primary" disabled={saving || !dirty} onClick={save}>
            {saving ? <span className="spinner" /> : Str.save.get(ui)}
          </button>
        </div>
      </header>

      <aside className="ed-side left">
        <section className={section("add")}>
          {sheetHead("Add")}
          <div className="chip-row">
            <button className="chip" onClick={() => add(`line:${Date.now()}`)}>+ Line</button>
            <button className="chip" onClick={() => add(`deco:${Date.now()}`)}>+ Pattern</button>
            {!photo.show && <button className="chip" onClick={() => { setPhoto({ show: true }); select("photo:0"); }}>+ Photo</button>}
            {hidden.map((k) => <button key={k} className="chip" onClick={() => add(k)}>+ {nameOf(k)}</button>)}
            <button className="chip" onClick={() => setFieldForm(blankField())}>+ New field</button>
            {fields.filter((f) => !f.active).map((f) => (
              <button key={f.id} className="chip" onClick={() => setFieldOn(f, true)}>+ {fieldLabel(f).get(lang)}</button>
            ))}
          </div>
        </section>
        <section className={section("layers")}>
          {sheetHead("Layers")}
          <p className="hint">{placed ? "Arrows: bring forward or send back." : "Arrows: move up or down the receipt."}</p>
          <ul className="ed-layers">
            {layerKeys.map((k) => (
              <li key={k} className={`${selected === k ? "on" : ""} ${isHidden(k) ? "off" : ""}`}>
                <button className="ed-layer-name" onClick={() => select(k)}>{nameOf(k)}</button>
                {canHide(k) && (
                  <IconBtn icon={isHidden(k) ? "eyeOff" : "eye"} label={`${isHidden(k) ? "Show" : "Hide"} ${nameOf(k)}`}
                    onClick={() => setHidden(k, !isHidden(k))} />
                )}
                {k !== "photo:0" && (
                  <IconBtn icon={isLocked(k) ? "lock" : "unlock"} label={`${isLocked(k) ? "Unlock" : "Lock"} ${nameOf(k)}`}
                    active={isLocked(k)} onClick={() => patchStyle(k, { locked: !isLocked(k) })} />
                )}
                {k !== "photo:0" && !["mandir", "mandirAddress", "title"].includes(k) && (
                  <>
                    <IconBtn icon="up" label={`Move ${nameOf(k)} up`} onClick={() => shift(k, -1)} />
                    <IconBtn icon="down" label={`Move ${nameOf(k)} down`} onClick={() => shift(k, 1)} />
                  </>
                )}
                {canDelete(k) && <IconBtn icon="trash" label={`Delete ${nameOf(k)}`} onClick={() => void remove(k)} />}
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <main className="ed-stage" ref={stage}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}>
        {!built ? <span className="spinner" /> : (
          <div className="ed-sheet" style={{ width: `${zoom * 100}%`, aspectRatio: `${built.page.aspect}` }}>
            {/* The paper of the chosen page; the receipt sits on it where the PDF puts it. */}
            <div className="ed-paper" style={{ background: design.theme.paper }} />
            <div className="ed-content" ref={sheet} style={{
              left: pct(built.page.x, 1), top: pct(built.page.y, 1),
              width: pct(built.page.w, 1), height: pct(built.page.h, 1),
            }}>
            <img src={built.previewPngUrl} alt="Receipt preview with sample values" draggable={false} />
            {blocks.map((b) => (
              <button key={b.key} type="button" aria-label={nameOf(b.key)}
                className={`ed-block ${selected === b.key ? "selected" : ""} ${drag?.key === b.key ? "dragging" : ""}`}
                style={boxStyle(b)}
                onClick={(e) => e.detail === 0 && select(b.key)}>
                {selected === b.key && resizing && <span className="ed-size">{Math.round(b.w)}</span>}
                {selected === b.key && b.key !== "photo:0" && !drag && !isLocked(b.key) && ([-1, 1] as const).map((side) => (
                  <span key={side} className="ed-handle side" data-side={side} style={{ left: side < 0 ? 0 : "100%", top: "50%" }} />
                ))}
                {selected === b.key && b.key === "photo:0" && CORNERS.map(([sx, sy], i) => (
                  <span key={i} className="ed-handle" data-corner={i}
                    style={{ left: sx < 0 ? 0 : "100%", top: sy < 0 ? 0 : "100%", cursor: sx === sy ? "nwse-resize" : "nesw-resize" }} />
                ))}
              </button>
            ))}
            {guides.x !== undefined && <span className="ed-guide v" style={{ left: pct(guides.x, built.width) }} />}
            {guides.y !== undefined && <span className="ed-guide h" style={{ top: pct(guides.y, built.height) }} />}
            </div>
          </div>
        )}
      </main>

      <aside className="ed-side right">
        {fieldForm && (
          <section className="ed-section open is-item is-photo">
            {sheetHead(fieldForm.id ? "Edit field" : "New field")}
            <label className="ed-control">
              <span>Name (English) *</span>
              <input value={fieldForm.labelEn} maxLength={120} onChange={(e) => setFieldForm({ ...fieldForm, labelEn: e.target.value })} />
            </label>
            <label className="ed-control">
              <span>Name (हिंदी) — optional</span>
              <input value={fieldForm.labelHi} maxLength={120} onChange={(e) => setFieldForm({ ...fieldForm, labelHi: e.target.value })} />
            </label>
            <label className="ed-control">
              <span>Name (বাংলা) — optional</span>
              <input value={fieldForm.labelBn} maxLength={120} onChange={(e) => setFieldForm({ ...fieldForm, labelBn: e.target.value })} />
            </label>
            <Seg label="Type" value={fieldForm.type} options={["TEXT", "NUMBER", "CHOICE"] as const}
              labelOf={(v) => ({ TEXT: "Text", NUMBER: "Number", CHOICE: "Choice" })[v]}
              onChange={(type: FieldType) => setFieldForm({ ...fieldForm, type })} />
            {fieldForm.type === "CHOICE" && (
              <label className="ed-control">
                <span>Choices (comma separated)</span>
                <input value={fieldForm.options} onChange={(e) => setFieldForm({ ...fieldForm, options: e.target.value })} />
              </label>
            )}
            <Toggle label="Required" value={fieldForm.required} onChange={(required) => setFieldForm({ ...fieldForm, required })} />
            <Toggle label="Show on receipt" value={fieldForm.onPdf} onChange={(onPdf) => setFieldForm({ ...fieldForm, onPdf })} />
            <Toggle label="Printed beside the signature" value={fieldForm.atSignature} onChange={(atSignature) => setFieldForm({ ...fieldForm, atSignature })} />
            <div className="chip-row">
              <button className="chip" disabled={!fieldForm.labelEn.trim()} onClick={saveFieldForm}>Save field</button>
              <button className="chip" onClick={() => setFieldForm(null)}>Cancel</button>
            </div>
          </section>
        )}
        {selected && selected !== "photo:0" && (
          <section className={`${section("item")} is-item`}>
            {sheetHead(nameOf(selected))}
            <div className="chip-row" role="group" aria-label="Actions">
              {isExtra(selected) && <button className="chip" onClick={() => duplicate(selected)}>Duplicate</button>}
              {canHide(selected) && (
                <button className="chip" onClick={() => setHidden(selected, !isHidden(selected))}>
                  {isHidden(selected) ? "Show" : "Hide"}
                </button>
              )}
              <button className="chip" onClick={() => patchStyle(selected, { locked: !isLocked(selected) })}>
                {isLocked(selected) ? "Unlock" : "Lock"}
              </button>
              {ownField(selected) && (
                <button className="chip" onClick={() => setFieldForm(editField(ownField(selected)!))}>Edit field</button>
              )}
              {canDelete(selected) && <button className="chip danger" onClick={() => void remove(selected)}>Delete</button>}
            </div>
            {selected.startsWith("deco:") && (
              <OrnamentPicker label="Pattern design" value={styleOf(design, selected).ornament}
                options={SIDE_MARKS.filter((m) => m !== "notch")}
                colour={styleOf(design, selected).color || design.theme.accent} paper={design.theme.paper}
                onChange={(ornament) => patchStyle(selected, { ornament })} />
            )}
            {box && (
              <Group title="Position and size" open>
                <div className="ed-grid">
                  <Num label="X (left)" value={box.x} max={SHEET_WIDTH} onChange={(x) => setBox(selected, { x }, "x")} />
                  <Num label="Y (top)" value={box.y} max={4000} onChange={(y) => setBox(selected, { y }, "y")} />
                  <Num label="Width" value={box.w} max={SHEET_WIDTH} onChange={(w) => setBox(selected, { w: Math.max(60, w) }, "w")} />
                </div>
                <div className="chip-row" role="group" aria-label="Place on page">
                  <button className="chip" onClick={() => setBox(selected, { x: 45 })}>Left</button>
                  <button className="chip" onClick={() => setBox(selected, { x: Math.round((SHEET_WIDTH - box.w) / 2) })}>Centre</button>
                  <button className="chip" onClick={() => setBox(selected, { x: Math.max(0, SHEET_WIDTH - 48 - box.w) })}>Right</button>
                  <button className="chip" onClick={() => setBox(selected, { x: 45, w: SHEET_WIDTH - 93 })}>Full width</button>
                </div>
                <div className="chip-row" role="group" aria-label="Layer">
                  <button className="chip" onClick={() => layer(selected, true)}>Bring to front</button>
                  <button className="chip" onClick={() => layer(selected, false)}>Send to back</button>
                </div>
              </Group>
            )}
            <ElementProps
              kind={kindOf(selected)}
              st={styleOf(design, selected)}
              theme={design.theme}
              onPatch={(patch, tag) => patchStyle(selected, patch, tag)}
              onReset={() => resetStyle(selected)}
            />
            {(BUILTIN_LABEL[selected] || selected.startsWith("cf:")) && (
              <Group title="Name on receipt" open={false}>
                <label className="ed-control">
                  <span>Name on receipt ({langLabel(lang)})</span>
                  <input maxLength={120} value={designs[lang]?.labels[selected] ?? ""} placeholder={nameOf(selected)}
                    onChange={(e) => rename(selected, e.target.value)} />
                </label>
              </Group>
            )}
          </section>
        )}

        <section className={section("page")}>
          {sheetHead("Page size")}
          <Seg label="Paper" value={settings.page.preset} options={Object.keys(PAGE_PRESETS) as PageKind[]}
            labelOf={(v) => PAGE_PRESETS[v].label} onChange={(preset) => setPage({ preset })} />
          {settings.page.preset === "custom" && (
            <div className="ed-check-row">
              <label className="ed-control">
                <span>Width (mm)</span>
                <input type="number" min={40} max={420} value={settings.page.widthMm}
                  onChange={(e) => setPage({ widthMm: Number(e.target.value) })} />
              </label>
              <label className="ed-control">
                <span>Height (mm, 0 = grows with receipt)</span>
                <input type="number" min={0} max={420} value={settings.page.heightMm}
                  onChange={(e) => setPage({ heightMm: Number(e.target.value) })} />
              </label>
            </div>
          )}
          <p className="hint">
            {settings.page.preset === "auto" ? "Receipt height is chosen by the receipt itself." : `${PAGE_PRESETS[settings.page.preset].label}: ${settings.page.widthMm} × ${settings.page.heightMm || "auto"} mm`}
          </p>
          {settings.page.heightMm > 0 && (
            <Toggle label="Landscape" value={settings.page.landscape} onChange={(landscape) => setPage({ landscape })} />
          )}
          <Toggle label="Show the counterfoil (office copy) in the preview" value={showCf} onChange={setShowCf} />
          <p className="hint">Applies at once, not on Save.</p>
        </section>

        <section className={`${section("photo")} is-photo`}>
          {sheetHead("Photo")}
          <label className="ed-check">
            <input type="checkbox" checked={photo.show}
              onChange={(e) => { setPhoto({ show: e.target.checked }); setSelected(e.target.checked ? "photo:0" : null); }} />
            Photo on the receipt
          </label>
          {photo.show && (
            <>
              <Seg label="Photo and text" value={photo.mode} options={PHOTO_MODES}
                labelOf={(m) => ({ behind: "Watermark", wrap: "Text around", front: "On top" })[m]} onChange={setMode} />
              <p className="hint">Drag it on the receipt. Pull any corner, or pinch, to resize.</p>
              <Slider label="Width" min={80} max={SHEET_WIDTH} step={10} value={photo.w}
                onChange={(w) => setPhoto({ w, x: Math.min(photo.x, SHEET_WIDTH - w) }, "photo-w")} />
              <Slider label="Strength" min={0.05} max={1} step={0.05} value={photo.opacity}
                onChange={(opacity) => setPhoto({ opacity }, "photo-o")} />
              <div className="chip-row">
                <button className="chip" onClick={() => setPhoto({ x: 40, y: 40, w: 240, opacity: 1, mode: "wrap" })}>Top left</button>
                <button className="chip" onClick={() => setPhoto({ x: 1042, y: 40, w: 240, opacity: 1, mode: "wrap" })}>Top right</button>
                <button className="chip" onClick={() => setPhoto({ x: 361, y: 300, w: 600, opacity: 0.12, mode: "behind" })}>Centre watermark</button>
              </div>
              <TemplePhotoSettings />
            </>
          )}
        </section>

        <section className={section("style")}>
          {sheetHead("Design")}
          {placed && (
            <div className="chip-row">
              <button className="chip" onClick={autoArrange}>Auto arrange again</button>
            </div>
          )}
          <Group title="Colours" open>
          <div className="chip-row">
            {PRESETS.map(([name, colors]) => (
              <button key={name} className="chip" onClick={() => theme(colors)}>
                <span className="ed-swatch" style={{ background: colors.accent }} /> {name}
              </button>
            ))}
          </div>
          <div className="ed-colors">
            {([["paper", "Paper"], ["ink", "Text"], ["accent", "Lines"]] as const).map(([k, name]) => (
              <label key={k}>
                <input type="color" value={design.theme[k]} onChange={(e) => theme({ [k]: e.target.value }, k)} /> {name}
              </label>
            ))}
          </div>
          {unreadable && <p className="inline-alert" role="alert">Hard to read. Pick darker text or lighter paper.</p>}
          </Group>
          <Group title="Text and spacing" open={false}>
          <Slider label="All text size" min={0.6} max={1.4} step={0.05} value={design.theme.fontScale} onChange={(fontScale) => theme({ fontScale }, "font")} />
          <Slider label="Space between rows" min={0} max={40} step={2} value={design.theme.rowGap} onChange={(rowGap) => theme({ rowGap }, "gap")} />
          </Group>
          <Group title="Border" open={false}>
          <Seg label="Start from a style" value="" options={Object.keys(BORDER_PRESETS)}
            onChange={(name) => theme(BORDER_PRESETS[name])} />
          <Seg label="Line style" value={design.theme.borderLine} options={BORDER_LINES} onChange={(borderLine) => theme({ borderLine })} />
          <Seg label="Number of lines" value={String(design.theme.borderLines)} options={["0", "1", "2", "3"]}
            onChange={(n) => theme({ borderLines: Number(n) })} />
          <Slider label="Outer thickness" min={1} max={14} step={0.5} value={design.theme.borderWidth} onChange={(borderWidth) => theme({ borderWidth }, "bwidth")} />
          {design.theme.borderLines > 1 && (
            <>
              <Slider label="Inner thickness" min={0.5} max={10} step={0.5} value={design.theme.borderInnerWidth} onChange={(borderInnerWidth) => theme({ borderInnerWidth }, "binner")} />
              <Slider label="Gap between lines" min={4} max={40} step={1} value={design.theme.borderGap} onChange={(borderGap) => theme({ borderGap }, "bgap")} />
            </>
          )}
          <Slider label="Gap from page edge" min={0} max={80} step={2} value={design.theme.borderInset} onChange={(borderInset) => theme({ borderInset }, "binset")} />
          <label className="ed-control">
            <span>Border colour</span>
            <span className="ed-colors">
              <input type="color" value={design.theme.borderColor || design.theme.accent} onChange={(e) => theme({ borderColor: e.target.value }, "bcolor")} />
              <button type="button" className="chip" onClick={() => theme({ borderColor: "" })}>Use Lines colour</button>
            </span>
          </label>
          </Group>
          <Group title="Corners and side marks" open={false}>
          <Seg label="Corner shape" value={design.theme.borderShape} options={BORDER_SHAPES} onChange={(borderShape) => theme({ borderShape })} />
          {design.theme.borderShape !== "square" && (
            <Slider label="Corner curve size" min={0} max={120} step={2} value={design.theme.borderRadius} onChange={(borderRadius) => theme({ borderRadius }, "bradius")} />
          )}
          <OrnamentPicker label="Corner design" value={design.theme.cornerStyle} options={CORNER_STYLES}
            colour={design.theme.cornerColor || design.theme.borderColor || design.theme.accent} paper={design.theme.paper}
            onChange={(cornerStyle) => theme(cornerStyle === "none" || design.theme.cornerSize > 12 ? { cornerStyle } : { cornerStyle, cornerSize: 20, cornerOffset: 14 })} />
          {design.theme.cornerStyle !== "none" && (
            <>
              <Slider label="Ornament size" min={3} max={120} step={1} value={design.theme.cornerSize} onChange={(cornerSize) => theme({ cornerSize }, "csize")} />
              <Slider label="Move inwards" min={-20} max={160} step={1} value={design.theme.cornerOffset} onChange={(cornerOffset) => theme({ cornerOffset }, "coff")} />
              <label className="ed-control">
                <span>Ornament colour</span>
                <span className="ed-colors">
                  <input type="color" value={design.theme.cornerColor || design.theme.borderColor || design.theme.accent} onChange={(e) => theme({ cornerColor: e.target.value }, "ccolor")} />
                  <button type="button" className="chip" onClick={() => theme({ cornerColor: "" })}>Border colour</button>
                </span>
              </label>
            </>
          )}
          <OrnamentPicker label="Side design" value={design.theme.sideMark} options={SIDE_MARKS}
            colour={design.theme.borderColor || design.theme.accent} paper={design.theme.paper}
            onChange={(sideMark) => theme({ sideMark })} />
          {design.theme.sideMark !== "none" && (
            <Slider label="How many on each side" min={1} max={12} step={1} value={design.theme.sideCount} onChange={(sideCount) => theme({ sideCount }, "scount")} />
          )}
          {design.theme.sideMark !== "none" && (
            <Slider label="Side mark size" min={3} max={80} step={1} value={design.theme.sideSize} onChange={(sideSize) => theme({ sideSize }, "ssize")} />
          )}
          </Group>
          <Group title="Lines and background" open={false}>
          <Seg label="Field underline" value={design.theme.line} options={LINE_STYLES} onChange={(line) => theme({ line })} />
          <Slider label="Underline thickness" min={1} max={6} step={0.5} value={design.theme.lineWidth} onChange={(lineWidth) => theme({ lineWidth }, "width")} />
          <Seg label="Background pattern" value={design.theme.pattern} options={PATTERNS} onChange={(pattern) => theme({ pattern })} />
          </Group>
          <button className="chip" onClick={() => {
            const next = { ...designs };
            delete next[lang];
            push(next);
          }}>
            {lang === "en" ? "Reset to template" : "Follow English again"}
          </button>
        </section>
      </aside>

      <nav className="ed-tools" aria-label="Tools">
        {(([["add", "＋", "Add"], ["style", "Aa", "Style"], ["photo", "▣", "Photo"], ["page", "▭", "Page"], ["layers", "≡", "Layers"]]) as const).map(([name, icon, label]) => (
          <button key={name} className={tool === name ? "on" : ""} onClick={() => setTool(tool === name ? null : name)}>
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
        {selected && selected !== "photo:0" && (
          <button className={tool === "item" ? "on" : ""} onClick={() => setTool(tool === "item" ? null : "item")}>
            <span aria-hidden="true">✎</span>
            Edit
          </button>
        )}
      </nav>
    </div>
  );
}

const ICONS = {
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeOff: "M3 3l18 18M10.6 6.2A10 10 0 0 1 22 12s-.9 1.6-2.7 3.1M6.5 7.6C3.6 9.4 2 12 2 12s3.5 6 10 6c1.3 0 2.5-.2 3.5-.6",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  unlock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2",
  up: "M12 19V6M6 11l6-6 6 6",
  down: "M12 5v13M6 13l6 6 6-6",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
} as const;

function IconBtn({ icon, label, onClick, active }: { icon: keyof typeof ICONS; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" className={`ed-icon ${active ? "on" : ""}`} aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
    </button>
  );
}

/** Which controls make sense for an element: free text, a labelled field, or a line/pattern. */
function kindOf(key: string): "text" | "field" | "line" {
  if (key.startsWith("line:") || key.startsWith("deco:")) return "line";
  if (key.startsWith("f:")) return "field";
  if (["no", "date", "donor", "address", "phone", "words", "purpose", "note", "ref", "collection"].includes(key)) return "field";
  return "text";
}

/** The look controls for one element. Every change is kept only for this element. */
function ElementProps({ kind, st, theme, onPatch, onReset }: {
  kind: "text" | "field" | "line";
  st: ElementStyle;
  theme: Theme;
  onPatch: (patch: Partial<ElementStyle>, tag: string) => void;
  onReset: () => void;
}) {
  const shownColour = st.color || (kind === "line" ? theme.accent : theme.ink);
  const shownUnderline = st.underlineWidth || theme.lineWidth;
  return (
    <>
      <Group title={kind === "line" ? "Look" : "Text"} open>
        <Slider label="Size" min={0.6} max={1.8} step={0.05} value={st.size}
          onChange={(size) => onPatch({ size }, "size")} />
        {kind !== "line" && (
          <>
            <Slider label="Line spacing" min={0.8} max={2.5} step={0.05} value={st.lineHeight}
              onChange={(lineHeight) => onPatch({ lineHeight }, "lh")} />
            <Toggle label="Wrap long text to the next line" value={st.wrap} onChange={(wrap) => onPatch({ wrap }, "wrap")} />
          </>
        )}
        <label className="ed-control">
          <span>{kind === "line" ? "Colour" : "Text colour"}</span>
          <span className="ed-colors">
            <input type="color" value={shownColour} onChange={(e) => onPatch({ color: e.target.value }, "color")} />
            <button type="button" className="chip" onClick={() => onPatch({ color: "" }, "color")}>Theme colour</button>
          </span>
        </label>
        {kind !== "line" && (
          <div className="ed-check-row">
            <Toggle label="Bold" value={st.bold} onChange={(bold) => onPatch({ bold }, "bold")} />
            {kind === "text" && <Toggle label="Italic" value={st.italic} onChange={(italic) => onPatch({ italic }, "italic")} />}
          </div>
        )}
        {kind === "text" && (
          <Seg label="Alignment" value={st.align} options={ALIGNS} allowDefault
            onChange={(align) => onPatch({ align }, "align")} />
        )}
        <Slider label="Opacity" min={0.1} max={1} step={0.05} value={st.opacity}
          onChange={(opacity) => onPatch({ opacity }, "opacity")} />
      </Group>
      {kind !== "text" && (
        <Group title={kind === "line" ? "Line" : "Underline"} open={false}>
          <Seg label="Style" value={st.underline} options={UNDERLINE_CHOICES}
            onChange={(underline) => onPatch({ underline }, "underline")} />
          {kind === "field" && (
            <label className="ed-control">
              <span>Colour</span>
              <span className="ed-colors">
                <input type="color" value={st.underlineColor || theme.accent}
                  onChange={(e) => onPatch({ underlineColor: e.target.value }, "ucolour")} />
                <button type="button" className="chip" onClick={() => onPatch({ underlineColor: "" }, "ucolour")}>Lines colour</button>
              </span>
            </label>
          )}
          <Slider label="Thickness" min={0.5} max={6} step={0.5} value={shownUnderline}
            onChange={(underlineWidth) => onPatch({ underlineWidth }, "uwidth")} />
        </Group>
      )}
      <button type="button" className="chip" onClick={onReset}>Reset look</button>
    </>
  );
}

/** A titled part of a panel that opens and closes, so the controls are not one long list. */
function Group({ title, open, children }: { title: string; open: boolean; children: React.ReactNode }) {
  return (
    <details className="ed-group" open={open}>
      <summary>{title}</summary>
      <div className="ed-group-body">{children}</div>
    </details>
  );
}

function Num({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="ed-control">
      <span>{label}</span>
      <input type="number" min={0} max={max} value={Math.round(value)}
        onChange={(e) => onChange(clamp(Number(e.target.value) || 0, 0, max))} />
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ed-check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Slider({ label, value, onChange, min, max, step }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number;
}) {
  return (
    <label className="ed-control">
      <span>{label}: {Number.isInteger(step) ? value : Number(value.toFixed(2))}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** The form for a receipt field, in the playground. Same fields as Settings → Fields. */
interface FieldDraft {
  id: number;
  labelHi: string;
  labelBn: string;
  labelEn: string;
  type: FieldType;
  options: string;
  required: boolean;
  onPdf: boolean;
  atSignature: boolean;
}

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Designs that hug a corner: their thumbnail is drawn from the top-left instead of the middle. */
const CORNER_ONLY = ["vine", "fan", "bracket", "arc"];

/** Ornament choices as little pictures, drawn by the same code that draws the receipt. */
function OrnamentPicker<T extends Theme["cornerStyle"] | Theme["sideMark"]>({ label, value, options, colour, paper, onChange }: {
  label: string; value: T; options: readonly T[]; colour: string; paper: string; onChange: (v: T) => void;
}) {
  return (
    <div className="ed-control">
      <span>{label}: {title(value)}</span>
      <div className="ed-designs" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} aria-label={title(o)} title={title(o)}
            className={value === o ? "on" : ""} style={{ background: paper }} onClick={() => onChange(o)}>
            {o === "none" ? "✕" : (
              <canvas width={96} height={96} aria-hidden="true" ref={(el) => {
                const ctx = el?.getContext("2d");
                if (!ctx) return;
                ctx.clearRect(0, 0, 96, 96);
                ctx.fillStyle = colour;
                ctx.strokeStyle = colour;
                const hug = CORNER_ONLY.includes(o);
                const size = hug ? (o === "vine" ? 28 : 40) : o === "notch" ? 26 : 34;
                ornament(ctx, o, hug ? 14 : 48, hug ? 14 : 48, size, 1, 1, o === "notch" ? colour : paper);
              }} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A row of chips to pick one of a few styles. Shows every choice at once, so none is hidden. */
function Seg<T extends string>({ label, value, options, onChange, allowDefault = false, labelOf }: {
  label: string; value: T | ""; options: readonly T[]; onChange: (v: T) => void; allowDefault?: boolean;
  labelOf?: (v: T) => string;
}) {
  return (
    <div className="ed-control">
      <span>{label}</span>
      <div className="ed-seg" role="radiogroup" aria-label={label}>
        {allowDefault && (
          <button type="button" role="radio" aria-checked={value === ""} className={value === "" ? "on" : ""}
            onClick={() => onChange("" as T)}>
            Default
          </button>
        )}
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? "on" : ""}
            onClick={() => onChange(o)}>
            {labelOf ? labelOf(o) : title(o)}
          </button>
        ))}
      </div>
    </div>
  );
}
