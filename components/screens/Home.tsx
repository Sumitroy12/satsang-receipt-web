"use client";
import { formatMoney } from "../../lib/core/money";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";
import TemplePhoto from "../ui/TemplePhoto";
import { currentCollection } from "../../lib/data/gateway";

function todayEpochDay(): number {
  const d = new Date();
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000,
  );
}

export default function Home() {
  const { settings, receipts, go, startNew } = useStore();
  const lang = settings.uiLang;
  const todays = receipts.filter(
    (r) =>
      r.receipt.epochDay === todayEpochDay() && r.receipt.status === "ACTIVE",
  );
  const todayTotal = todays.reduce((s, r) => s + r.receipt.amountPaise, 0);
  const waiting = receipts.filter(
    (r) =>
      r.receipt.status === "ACTIVE" && r.receipt.sendState !== "SENT_CONFIRMED",
  );
  const recent = receipts.slice(0, 6);
  const locale = { hi: "hi-IN", bn: "bn-IN", en: "en-IN" }[lang];
  return (
    <>
      <header className="app-header">
        <div className="mandir-heading">
          <p className="top-line">{settings.greeting.get(lang)}</p>
          <h1>{settings.mandirName.get(lang)}</h1>
        </div>
        <time
          className="header-date"
          dateTime={new Date().toISOString().slice(0, 10)}
        >
          <Icon name="calendar" size={17} />
          {new Date().toLocaleDateString(locale, {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </time>
      </header>
      <TemplePhoto
        photo={settings.templePhotoDataUrl}
        className="home-temple-photo"
      />
      <div className="home-layout screen-body">
        <section
          className="home-main"
          aria-label={Str.recentReceipts.get(lang)}
        >
          {waiting.length > 0 && (
            <button className="banner" onClick={() => go({ kind: "receipts" })}>
              <Icon name="send" size={17} />
              <span>
                {Str.waitingToSend.get(lang)}: {waiting.length}
              </span>
              <Icon name="chevron" size={16} />
            </button>
          )}
          <div className="section-heading">
            <h2>{Str.recentReceipts.get(lang)}</h2>
            <button
              className="text-btn"
              onClick={() => go({ kind: "receipts" })}
            >
              {Str.viewAll.get(lang)} <Icon name="chevron" size={13} />
            </button>
          </div>
          <div className="card register-card">
            {!recent.length && (
              <div className="empty-state">
                <Icon name="receipt" size={35} />
                <h3>{Str.firstReceipt.get(lang)}</h3>
                <p>{Str.emptyReceiptHint.get(lang)}</p>
                <button
                  className="btn btn-secondary"
                  onClick={startNew}
                  disabled={currentCollection()?.status === "closed"}
                >
                  <Icon name="plus" size={17} />
                  {Str.newReceipt.get(lang)}
                </button>
              </div>
            )}
            {recent.map((r) => (
              <button
                key={r.receipt.id}
                className="receipt-item"
                onClick={() => go({ kind: "detail", id: r.receipt.id })}
              >
                <span className="receipt-avatar">
                  {r.receipt.donorName.trim().slice(0, 1).toUpperCase() || "?"}
                </span>
                <span className="details">
                  <span className="donor-name">{r.receipt.donorName}</span>
                  <span className="meta">{r.receipt.receiptNo}</span>
                </span>
                <span className="receipt-amount">
                  <span className="amount">
                    {formatMoney(r.receipt.amountPaise)}
                  </span>
                  <StatusLabel receipt={r.receipt} lang={lang} />
                </span>
              </button>
            ))}
          </div>
        </section>
        <aside className="home-aside">
          <section
            className="daily-summary"
            aria-label={Str.todayCollection.get(lang)}
          >
            <span>{Str.todayCollection.get(lang)}</span>
            <p className="amount">{formatMoney(todayTotal)}</p>
            <div className="summary-foot">
              <Icon name="receipt" size={16} />
              <span>
                {todays.length} {Str.receipts.get(lang)} · {Str.today.get(lang)}
              </span>
            </div>
            <button
              className="btn btn-primary"
              onClick={startNew}
              disabled={currentCollection()?.status === "closed"}
            >
              <Icon name="plus" size={18} />
              {Str.newReceipt.get(lang)}
            </button>
          </section>
          <div className="quick-links">
            <button
              className="quick-link"
              onClick={() => go({ kind: "report" })}
            >
              <Icon name="chart" size={18} />
              <span>{Str.report.get(lang)}</span>
              <Icon name="chevron" size={14} />
            </button>
            <button
              className="quick-link"
              onClick={() => go({ kind: "settingsHome" })}
            >
              <Icon name="settings" size={18} />
              <span>{Str.settings.get(lang)}</span>
              <Icon name="chevron" size={14} />
            </button>
          </div>
          <p className="aside-note">{Str.centralNumberHint.get(lang)}</p>
        </aside>
      </div>
    </>
  );
}

function StatusLabel({
  receipt,
  lang,
}: {
  receipt: { status: string; sendState: string };
  lang: "hi" | "bn" | "en";
}) {
  const cls =
    receipt.status === "CANCELLED"
      ? "status-cancelled"
      : receipt.sendState === "SENT_CONFIRMED"
        ? "status-sent"
        : "status-pending";
  const text =
    receipt.status === "CANCELLED"
      ? Str.cancelled.get(lang)
      : (receipt.sendState === "SENT_CONFIRMED" ? Str.sent : Str.pending).get(
          lang,
        );
  return (
    <span className={`meta ${cls}`}>
      <span className="status-dot" />
      {text}
    </span>
  );
}
