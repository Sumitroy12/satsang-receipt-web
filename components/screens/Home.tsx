"use client";
import { formatMoney } from "../../lib/core/money";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";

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
      </div>
      <div className="screen-body">
        <div className="row">
          <span>
            {Str.today.get(lang)} ({todays.length})
          </span>
          <strong style={{ fontSize: 22, color: "var(--sindoor)" }}>{formatMoney(todayTotal)}</strong>
        </div>
        <button className="btn btn-primary" onClick={() => go({ kind: "newReceipt" })}>
          {Str.newReceipt.get(lang)}
        </button>
        {waiting.length > 0 && (
          <div className="card row" style={{ cursor: "pointer" }} onClick={() => go({ kind: "receipts" })}>
            <span>
              {Str.waitingToSend.get(lang)}: {waiting.length}
            </span>
            <span>›</span>
          </div>
        )}
        <div className="section-title">{Str.receipts.get(lang)}</div>
        <div className="card">
          {recent.length === 0 && <div className="hint">{Str.noReceipts.get(lang)}</div>}
          {recent.map((r) => (
            <div key={r.receipt.id} className="receipt-item" onClick={() => go({ kind: "detail", id: r.receipt.id })}>
              <div>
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
  if (receipt.status === "CANCELLED") return <span className="meta status-cancelled">{Str.cancelled.get(lang)}</span>;
  if (receipt.sendState === "SENT_CONFIRMED") return <span className="meta status-sent">{Str.sent.get(lang)}</span>;
  return <span className="meta status-pending">{Str.pending.get(lang)}</span>;
}
