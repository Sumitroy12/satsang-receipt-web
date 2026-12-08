// Three languages the receipt and app support. Mirrors the Android app's core/Lang.kt.
export type LangCode = "hi" | "bn" | "en";

export const LANGS: LangCode[] = ["hi", "bn", "en"];

export function langLabel(lang: LangCode): string {
  switch (lang) {
    case "hi":
      return "हिंदी";
    case "bn":
      return "বাংলা";
    case "en":
      return "English";
  }
}

/** Text held in all three languages. `get` falls back hi -> bn -> en for app UI (never blank);
 *  `exact` returns only the chosen language ("" if that language is blank) for what gets PRINTED. */
export class Text3 {
  constructor(
    public hi: string = "",
    public bn: string = "",
    public en: string = "",
  ) {}

  get(lang: LangCode): string {
    const v = this.exact(lang);
    if (v) return v;
    return this.hi || this.bn || this.en;
  }

  exact(lang: LangCode): string {
    switch (lang) {
      case "hi":
        return this.hi;
      case "bn":
        return this.bn;
      case "en":
        return this.en;
    }
  }

  with(lang: LangCode, value: string): Text3 {
    const copy = new Text3(this.hi, this.bn, this.en);
    switch (lang) {
      case "hi":
        copy.hi = value;
        break;
      case "bn":
        copy.bn = value;
        break;
      case "en":
        copy.en = value;
        break;
    }
    return copy;
  }

  toJSON() {
    return { hi: this.hi, bn: this.bn, en: this.en };
  }

  static fromJSON(v: unknown): Text3 {
    if (!v || typeof v !== "object") return new Text3();
    const o = v as Record<string, unknown>;
    return new Text3(
      typeof o.hi === "string" ? o.hi : "",
      typeof o.bn === "string" ? o.bn : "",
      typeof o.en === "string" ? o.en : "",
    );
  }
}
