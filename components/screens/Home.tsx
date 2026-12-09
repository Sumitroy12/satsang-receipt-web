"use client";
import { formatMoney } from "../../lib/core/money";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";

function todayEpochDay(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 86_400_000);
}

export default function Home() {
  const { settings, receipts, go } = useStore();
  const lang = settings.uiLang;
  const today = todayEpochDay();
  const todays = receipts.filter((r) => r.receipt.epochDay === today && r.receipt.status === "ACTIVE");
  const todayTotal = todays.reduce((s, r) => s + r.receipt.amountPaise, 0);
  const waiting = receipts.filter((r) => r.receipt.status === "ACTIVE" && r.receipt.sendState !== "SENT_CONFIRMED");
  const recent = receipts.slice(0, 8);

  return (
    <>
      <div className="app-header">
        <div className="top-line">{settings.greeting.get(lang)}</div>
        <h1>{settings.mandirName.get(lang)}</h1>
        <div className="header-today">
          <span className="label">
            {Str.today.get(lang)} · {todays.length}
          </span>
          <span className="amount">{formatMoney(todayTotal)}</span>
        </div>
      </div>
      <div className="screen-body">
        <button className="btn btn-primary" onClick={() => go({ kind: "newReceipt" })}>
          <Icon name="plus" size={19} />
          {Str.newReceipt.get(lang)}
        </button>
        {waiting.length > 0 && (
          <div className="banner" onClick={() => go({ kind: "receipts" })}>
            <span>
              {Str.waitingToSend.get(lang)}: {waiting.length}
            </span>
            <Icon name="chevron" size={18} />
          </div>
        )}
        <div className="section-title">{Str.receipts.get(lang)}</div>
        <div className="card" style={{ padding: recent.length ? "4px 18px" : 18 }}>
          {recent.length === 0 && <div className="hint">{Str.noReceipts.get(lang)}</div>}
          {recent.map((r) => (
            <div key={r.receipt.id} className="receipt-item" onClick={() => go({ kind: "detail", id: r.receipt.id })}>
              <div className="receipt-avatar">{r.receipt.donorName.trim().slice(0, 1).toUpperCase() || "?"}</div>
              <div className="details">
                <div>{r.receipt.donorName}</div>
                <div className="meta">{r.receipt.receiptNo}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="amount">{formatMoney(r.receipt.amountPaise)}</div>
                <StatusLabel receipt={r.receipt} lang={lang} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function StatusLabel({ receipt, lang }: { receipt: { status: string; sendState: string }; lang: "hi" | "bn" | "en" }) {
  const cls = receipt.status === "CANCELLED" ? "status-cancelled" : receipt.sendState === "SENT_CONFIRMED" ? "status-sent" : "status-pending";
  const text = receipt.status === "CANCELLED" ? Str.cancelled.get(lang) : (receipt.sendState === "SENT_CONFIRMED" ? Str.sent : Str.pending).get(lang);
  return (
    <span className={`meta ${cls}`}>
      <span className="status-dot" />
      {text}
    </span>
  );
}
