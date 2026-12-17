// Drawing helpers bound to one canvas 2D context, playing the same role as the Android app's
// pdf/ReceiptPdf.kt "Pen" class (StaticLayout there -> manual word-wrap here). Every text helper
// takes the TOP of the text box, like the Android version, so the rest of the layout code ports
// 1:1 without rethinking coordinates.
import { fontSpec } from "./fonts";
import type { LineStyle } from "../ui/layout";
import { DEFAULT_THEME, Theme } from "../ui/layout";

export const CANCEL_MARK = "rgba(163,22,26,0.33)";

/** Per-field look used by Pen.field. Every key is optional; missing means the theme's. */
export interface FieldLook {
  /** Label and value colour. */
  ink?: string;
  valueBold?: boolean;
  underline?: LineStyle;
  underlineColor?: string;
  underlineWidth?: number;
}

export interface Option {
  label: string;
  ticked: boolean;
}

interface TextOpts {
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  color?: string;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  value: string,
  width: number,
  size: number,
  bold: boolean,
  italic: boolean,
): string[] {
  ctx.font = fontSpec(size, bold, italic);
  const lines: string[] = [];
  for (const paragraph of value.split("\n")) {
    const words = paragraph.split(" ");
    let line = "";
    for (const word of words) {
      if (ctx.measureText(word).width > width) {
        if (line) {
          lines.push(line);
          line = "";
        }
        const parts = new Intl.Segmenter(undefined, {
          granularity: "grapheme",
        }).segment(word);
        for (const { segment } of parts) {
          if (line && ctx.measureText(line + segment).width > width) {
            lines.push(line);
            line = "";
          }
          line += segment;
        }
        continue;
      }
      const candidate = line ? line + " " + word : word;
      if (line && ctx.measureText(candidate).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

export class Pen {
  /** Line spacing as a multiple of the size; the fonts' natural value is about 1.25. */
  leading = 1.25;

  constructor(
    private ctx: CanvasRenderingContext2D,
    private theme: Theme = DEFAULT_THEME,
  ) {
    ctx.textBaseline = "top";
  }

  measureText(
    value: string,
    size: number,
    bold = false,
    italic = false,
  ): number {
    this.ctx.font = fontSpec(size, bold, italic);
    return this.ctx.measureText(value).width;
  }

  height(value: string, width: number, size: number, bold = false): number {
    const lines = wrapLines(this.ctx, value, width, size, bold, false);
    return lines.length * size * this.leading;
  }

  /** Wrapped text; returns the height drawn. */
  text(
    value: string,
    x: number,
    top: number,
    width: number,
    size: number,
    opts: TextOpts = {},
  ): number {
    if (!value) return 0;
    const { bold = false, italic = false, align = "left", color = this.theme.ink } = opts;
    const ctx = this.ctx;
    const lines = wrapLines(ctx, value, Math.max(width, 1), size, bold, italic);
    ctx.font = fontSpec(size, bold, italic);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    const lh = size * this.leading;
    lines.forEach((line, i) => {
      const lx = align === "center" ? x + width / 2 : align === "right" ? x + width : x;
      ctx.fillText(line, lx, top + i * lh);
    });
    ctx.textAlign = "left";
    return lines.length * lh;
  }

  /** Centred maroon heading; returns the new bottom. [oneLine] shrinks the text to fit (min 60%). */
  centered(
    value: string,
    left: number,
    right: number,
    top: number,
    size: number,
    opts: { bold?: boolean; italic?: boolean; oneLine?: boolean; color?: string } = {},
  ): number {
    if (!value || !value.trim()) return top;
    const { bold = false, italic = false, oneLine = false, color = this.theme.accent } = opts;
    const width = right - left;
    let fitted = size;
    if (oneLine) {
      const needed = this.measureText(value, size, bold, italic);
      if (needed > width)
        fitted = Math.max(size * 0.6, (size * (width - 4)) / needed);
    }
    return (
      top +
      this.text(value, left, top, width, fitted, {
        bold,
        italic,
        align: "center",
        color,
      })
    );
  }

  /** Centred text with a short rule on both sides when there is room. */
  ornamented(
    value: string,
    mid: number,
    top: number,
    width: number,
    size: number,
  ): number {
    if (!value || !value.trim()) return top;
    const textWidth = this.measureText(value, size);
    const bottom = this.centered(
      value,
      mid - width / 2,
      mid + width / 2,
      top,
      size,
      { oneLine: true },
    );
    const side = (width - textWidth) / 2 - 18;
    if (side > 30) {
      const line = Math.min(side, 130);
      const y = (top + bottom) / 2;
      this.rule(mid - textWidth / 2 - 18 - line, y, mid - textWidth / 2 - 18);
      this.rule(mid + textWidth / 2 + 18, y, mid + textWidth / 2 + 18 + line);
    }
    return bottom;
  }

  rule(x1: number, y: number, x2: number, style = this.theme.line, color = this.theme.accent, width = this.theme.lineWidth) {
    if (x2 <= x1 || style === "none") return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (style === "dashed") ctx.setLineDash([14, 9]);
    if (style === "dotted") {
      ctx.setLineDash([0.1, 9]);
      ctx.lineCap = "round";
      ctx.lineWidth += 1;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  /** "Label : value" with a ruled line under every line of the value. Returns the next top. */
  field(
    label: string,
    value: string,
    left: number,
    right: number,
    top: number,
    size: number,
    italic = false,
    look: FieldLook = {},
  ): number {
    const heading = `${label} :`;
    let valueLeft = left + this.measureText(heading, size, false, italic) + 14;
    let valueTop = top;
    const words = value.split(" ").filter(Boolean);
    const longestWord = words.length
      ? Math.max(...words.map((w) => this.measureText(w, size)))
      : 0;
    if (right - valueLeft < Math.max(150, longestWord)) {
      valueTop += this.text(heading, left, top, right - left, size, { italic, color: look.ink ?? this.theme.ink });
      valueLeft = left;
    } else {
      this.text(heading, left, top, valueLeft - left, size, { italic, color: look.ink ?? this.theme.ink });
    }
    const lines = wrapLines(
      this.ctx,
      value,
      right - valueLeft,
      size,
      false,
      false,
    );
    const lh = size * this.leading;
    this.ctx.font = fontSpec(size, look.valueBold === true);
    this.ctx.fillStyle = look.ink ?? this.theme.ink;
    this.ctx.textAlign = "left";
    lines.forEach((line, i) => {
      const y = valueTop + i * lh;
      this.ctx.fillText(line, valueLeft, y);
      this.rule(valueLeft, y + size * 1.25, right, look.underline ?? this.theme.line, look.underlineColor ?? this.theme.accent, look.underlineWidth || this.theme.lineWidth);
    });
    return valueTop + lines.length * lh + size * 0.45;
  }

  /** Checkboxes side by side, wrapping to new rows. Returns the next top. */
  boxes(
    options: Option[],
    left: number,
    right: number,
    top: number,
    size: number,
  ): number {
    const side = size * 0.8;
    let x = left;
    let y = top;
    let rowHeight = 0;
    for (const option of options) {
      const full = right - left - side - 12;
      const labelWidth = Math.min(
        Math.ceil(this.measureText(option.label, size, option.ticked)) + 2,
        full,
      );
      const width = side + 12 + labelWidth;
      if (x > left && x + width > right) {
        x = left;
        y += rowHeight + 6;
        rowHeight = 0;
      }
      const h = this.text(option.label, x + side + 12, y, labelWidth, size, {
        bold: option.ticked,
      });
      const boxTop = y + (Math.min(h, size * 1.4) - side) / 2;
      const ctx = this.ctx;
      ctx.strokeStyle = this.theme.accent;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x, boxTop, side, side);
      if (option.ticked) {
        ctx.beginPath();
        ctx.moveTo(x + side * 0.18, boxTop + side * 0.52);
        ctx.lineTo(x + side * 0.42, boxTop + side * 0.78);
        ctx.lineTo(x + side * 0.92, boxTop + side * 0.1);
        ctx.lineWidth = 4.5;
        ctx.stroke();
      }
      rowHeight = Math.max(rowHeight, h);
      x += width + 36;
    }
    return y + rowHeight + size * 0.4;
  }

  /** Draws an image fitted (contain) and centred inside the given box. */
  picture(
    img: CanvasImageSource,
    naturalW: number,
    naturalH: number,
    box: { left: number; top: number; right: number; bottom: number },
  ) {
    const boxW = box.right - box.left;
    const boxH = box.bottom - box.top;
    const fit = Math.min(boxW / naturalW, boxH / naturalH);
    const w = naturalW * fit;
    const h = naturalH * fit;
    const x = box.left + (boxW - w) / 2;
    const y = box.top + (boxH - h) / 2;
    this.ctx.drawImage(img, x, y, w, h);
  }
}
