// Amount in words, Indian system (hundred, thousand, lakh, crore). Ported 1:1 from the
// Android app's core/AmountWords.kt so both apps print the same words for the same amount.
import { LangCode } from "./lang";

const HI = (
  "शून्य एक दो तीन चार पाँच छह सात आठ नौ " +
  "दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस " +
  "बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस " +
  "तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस " +
  "चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास " +
  "पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ " +
  "साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर " +
  "सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी " +
  "अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी " +
  "नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे"
).split(" ");

const BN = (
  "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় " +
  "দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ " +
  "কুড়ি একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ " +
  "ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ " +
  "চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ " +
  "পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট " +
  "ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর " +
  "সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি " +
  "আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টাশি ঊননব্বই " +
  "নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই"
).split(" ");

const EN_SMALL =
  "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
    " ",
  );
const EN_TENS = "Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");

function below100(n: number, lang: LangCode): string {
  switch (lang) {
    case "hi":
      return HI[n];
    case "bn":
      return BN[n];
    case "en":
      return n < 20 ? EN_SMALL[n] : EN_TENS[Math.floor(n / 10) - 2] + (n % 10 === 0 ? "" : " " + EN_SMALL[n % 10]);
  }
}

const UNIT_NAMES: [number, Record<LangCode, string>][] = [
  [1_00_00_000, { hi: "करोड़", bn: "কোটি", en: "Crore" }],
  [1_00_000, { hi: "लाख", bn: "লক্ষ", en: "Lakh" }],
  [1_000, { hi: "हज़ार", bn: "হাজার", en: "Thousand" }],
  [100, { hi: "सौ", bn: "শো", en: "Hundred" }],
];

/** Whole number to words. The crore/lakh part recurses, so 150 crore also works. */
export function numberWords(n: number, lang: LangCode): string {
  if (n < 100) return below100(n, lang);
  const parts: string[] = [];
  let rest = n;
  for (const [unit, name] of UNIT_NAMES) {
    const count = Math.floor(rest / unit);
    if (count > 0) parts.push(numberWords(count, lang) + " " + name[lang]);
    rest %= unit;
  }
  if (rest > 0) parts.push(below100(rest, lang));
  return parts.join(" ");
}

/** Full receipt line, e.g. "पाँच सौ एक रुपये मात्र". */
export function rupeesWords(paise: number, lang: LangCode): string {
  const r = Math.floor(paise / 100);
  const p = paise % 100;
  const whole = numberWords(r, lang);
  const fraction = p === 0 ? "" : numberWords(p, lang);
  switch (lang) {
    case "hi":
      return `${whole} ${r === 1 ? "रुपया" : "रुपये"}` + (p === 0 ? "" : ` और ${fraction} पैसे`) + " मात्र";
    case "bn":
      return `${whole} টাকা` + (p === 0 ? "" : ` ${fraction} পয়সা`) + " মাত্র";
    case "en":
      return `Rupees ${whole}` + (p === 0 ? "" : ` and ${fraction} Paise`) + " Only";
  }
}
