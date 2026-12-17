// Run: node --experimental-strip-types --test lib/ui/layout.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { cleanDesigns, cleanLayout, cleanPage, pagePoints, cleanTheme, cleanCounterfoil, removeKey, resolveDesign, resolveRows, DEFAULT_LAYOUT, DEFAULT_THEME } from "./layout.ts";

test("bad stored values fall back or are cleaned, required fields survive", () => {
  assert.deepEqual(cleanLayout(undefined), DEFAULT_LAYOUT);
  assert.deepEqual(cleanLayout([["no", "no", "junk", 5, "line:1"], "date"]), [["no", "line:1"], ["date"], ["donor"], ["amount"]]);
  const bad = cleanDesigns({ en: { theme: { paper: "url(x)", borderLine: "??", lineWidth: 99 }, sizes: { no: 50 } } });
  assert.deepEqual(bad.en.theme, DEFAULT_THEME);
  assert.deepEqual(bad.en.styles, {});
  assert.deepEqual(cleanDesigns({ en: { styles: { no: { size: 50, color: "red", align: "up", opacity: 0 } } } }).en.styles, { no: { size: 1, opacity: 1 } });
  assert.deepEqual(cleanDesigns({ en: { sizes: { no: 1.5 } } }).en.styles, { no: { size: 1.5 } });
});

test("hi/bn follow the English design but never its labels", () => {
  const designs = cleanDesigns({ en: { theme: { border: "none" }, labels: { title: "RECEIPT" } } });
  assert.equal(resolveDesign(designs, "hi").theme.borderLines, 0);
  assert.deepEqual(resolveDesign(designs, "hi").labels, {});
  assert.equal(resolveDesign(designs, "en").labels.title, "RECEIPT");
});

test("new extra fields appear above or beside the signature", () => {
  const rows = resolveRows([["no", "date", "donor", "amount"], ["sign"]], [{ key: "f:1" }, { key: "f:2", atSignature: true }]);
  assert.deepEqual(rows.slice(1), [["f:1"], ["f:2", "sign"]]);
});

test("removing keeps required fields; hand placements are validated", () => {
  assert.deepEqual(removeKey([["no"], ["note"]], "note"), [["no"]]);
  assert.deepEqual(removeKey([["no"]], "no"), [["no"]]);
  const free = cleanDesigns({ en: { free: { tall: { no: { x: -5, y: 10, w: 9999 }, bad: { x: "1" } }, wide: {} } } }).en.free;
  assert.deepEqual(free, { tall: { no: { x: 0, y: 10, w: 300, z: 0 } } });
});

test("border parts are validated, and an old style name becomes parts", () => {
  const t = cleanTheme({ borderLine: "wave", borderShape: "scoop", borderLines: 2, cornerStyle: "flower", cornerSize: 500, borderColor: "red" });
  assert.deepEqual([t.borderLine, t.borderShape, t.borderLines, t.cornerStyle, t.cornerSize, t.borderColor], ["wave", "scoop", 2, "flower", 7, ""]);
  const old = cleanTheme({ border: "double", borderWidth: 6, cornerMarks: false });
  assert.deepEqual([old.borderLines, old.borderShape, old.borderWidth, old.cornerStyle], [2, "square", 6, "none"]);
  assert.equal(cleanTheme({ border: "none" }).borderLines, 0);
});

test("page size: presets, legacy A6 switch, custom limits and points", () => {
  assert.deepEqual(cleanPage(undefined, true), { preset: "a6", widthMm: 105, heightMm: 148, landscape: false });
  assert.equal(cleanPage({ preset: "a4" }).heightMm, 297);
  assert.deepEqual(cleanPage({ preset: "custom", widthMm: 1000, heightMm: 5 }), { preset: "custom", widthMm: 210, heightMm: 297, landscape: false });
  const a6 = pagePoints(cleanPage({ preset: "a6" }));
  assert.ok(Math.abs(a6.widthPt - 297.6) < 0.2 && Math.abs(a6.heightPt - 419.5) < 0.2);
  assert.equal(pagePoints(cleanPage({ preset: "roll80" })).heightPt, 0);
  const land = pagePoints(cleanPage({ preset: "a5", landscape: true }));
  assert.ok(land.widthPt > land.heightPt);
});

test("counterfoil parts: known only, each once, missing ones added", () => {
  const rows = cleanCounterfoil([["cf:no"], ["cf:no", "cf:bogus"], "cf:amount"]);
  assert.deepEqual(rows.map((r) => r[0]).slice(0, 2), ["cf:no", "cf:amount"]);
  assert.equal(rows.length, 10);
  assert.equal(new Set(rows.flat()).size, 10);
});
