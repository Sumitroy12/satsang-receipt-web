"use client";
import { Str } from "../../lib/ui/strings";
import { Screen, useStore } from "../store";
import Icon, { IconName } from "./Icon";
import Brand from "./Brand";

const TABS: { screen: Screen; icon: IconName }[] = [
  { screen: { kind: "home" }, icon: "home" },
  { screen: { kind: "receipts" }, icon: "receipt" },
  { screen: { kind: "report" }, icon: "chart" },
  { screen: { kind: "settingsHome" }, icon: "settings" },
];

export default function BottomNav() {
  const { screen, tab, settings } = useStore();
  const lang = settings.uiLang;
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <div className="nav-brand"><Brand compact /></div>
      {TABS.map((t) => {
        const active = topKind(screen) === t.screen.kind;
        return (
          <button key={t.screen.kind} className={active ? "active" : ""} aria-current={active ? "page" : undefined} onClick={() => tab(t.screen)}>
            <span className="nav-icon">
              <Icon name={t.icon} size={21} />
            </span>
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
