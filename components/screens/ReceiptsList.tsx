"use client";
import { useState } from "react";
import { formatMoney } from "../../lib/core/money";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

type Filter = "all" | "pending" | "sent" | "cancelled";

export default function ReceiptsList() {
  const { receipts, settings, go } = useStore();
  const lang = settings.uiLang;
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const filtered = receipts.filter((r) => {
    if (filter === "pending" && (r.receipt.status !== "ACTIVE" || r.receipt.sendState === "SENT_CONFIRMED")) return false;
    if (filter === "sent" && r.receipt.sendState !== "SENT_CONFIRMED") return false;
    if (filter === "cancelled" && r.receipt.status !== "CANCELLED") return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return r.receipt.donorName.toLowerCase().includes(q) || r.receipt.receiptNo.toLowerCase().includes(q) || (r.receipt.phone ?? "").includes(q);
  });

  return (
    <>
      <SimpleHeader title={Str.receipts.get(lang)} />
      <div className="screen-body">
        <div className="field">
          <input placeholder="Name, number or receipt no." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="chip-row">
          {(["all", "pending", "sent", "cancelled"] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? "chip-active" : ""}`} onClick={() => setFilter(f)}>
              {{ all: Str.all, pending: Str.pending, sent: Str.sent, cancelled: Str.cancelled }[f].get(lang)}
            </button>
          ))}
        </div>
        <div className="card" style={{ padding: filtered.length ? "4px 18px" : 18 }}>
          {filtered.length === 0 && <div className="hint">{Str.noReceipts.get(lang)}</div>}
          {filtered.map((r) => (
            <div key={r.receipt.id} className="receipt-item" onClick={() => go({ kind: "detail", id: r.receipt.id })}>
              <div className="receipt-avatar">{r.receipt.donorName.trim().slice(0, 1).toUpperCase() || "?"}</div>
              <div className="details">
                <div>{r.receipt.donorName}</div>
                <div className="meta">{r.receipt.receiptNo}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="amount">{formatMoney(r.receipt.amountPaise)}</div>
                <span className={`meta ${statusClass(r.receipt)}`}>
                  <span className="status-dot" />
                  {statusLabel(r.receipt, lang)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function statusClass(r: { status: string; sendState: string }): string {
  if (r.status === "CANCELLED") return "status-cancelled";
  return r.sendState === "SENT_CONFIRMED" ? "status-sent" : "status-pending";
}

function statusLabel(r: { status: string; sendState: string }, lang: "hi" | "bn" | "en"): string {
  if (r.status === "CANCELLED") return Str.cancelled.get(lang);
  return (r.sendState === "SENT_CONFIRMED" ? Str.sent : Str.pending).get(lang);
}
