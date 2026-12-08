"use client";
import { Str } from "../../lib/ui/strings";
import { Screen, useStore } from "../store";

const TABS: { screen: Screen; icon: string; label: () => string }[] = [
  { screen: { kind: "home" }, icon: "🏠", label: () => Str.home.get("hi") },
  { screen: { kind: "receipts" }, icon: "🧾", label: () => Str.receipts.get("hi") },
  { screen: { kind: "report" }, icon: "📊", label: () => Str.report.get("hi") },
  { screen: { kind: "settingsHome" }, icon: "⚙️", label: () => Str.settings.get("hi") },
];

export default function BottomNav() {
  const { screen, tab, settings } = useStore();
  const lang = settings.uiLang;
  return (
    <nav className="bottom-nav">
      {TABS.map((t) => {
        const active = topKind(screen) === t.screen.kind;
        return (
          <button key={t.screen.kind} className={active ? "active" : ""} onClick={() => tab(t.screen)}>
            <span className="icon">{t.icon}</span>
            <span>{labelFor(t.screen.kind, lang)}</span>
          </button>
        );
      })}
    </nav>
  );
}

function topKind(screen: Screen): Screen["kind"] {
  if (screen.kind === "newReceipt" || screen.kind === "preview" || screen.kind === "sent") return "home";
  if (screen.kind === "detail") return "receipts";
  if (screen.kind === "heads" || screen.kind === "fields" || screen.kind === "design") return "settingsHome";
  return screen.kind;
}

function labelFor(kind: Screen["kind"], lang: "hi" | "bn" | "en"): string {
  switch (kind) {
    case "home":
      return Str.home.get(lang);
    case "receipts":
      return Str.receipts.get(lang);
    case "report":
      return Str.report.get(lang);
    case "settingsHome":
      return Str.settings.get(lang);
    default:
      return "";
  }
}
