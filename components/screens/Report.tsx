"use client";
import { useState } from "react";
import { formatMoney } from "../../lib/core/money";
import { inRange, receiptsToCsv, summarize } from "../../lib/core/report";
import { downloadFile } from "../../lib/share/sharing";
import { Str } from "../../lib/ui/strings";
import Icon from "../ui/Icon";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

function epochDay(d: Date): number {
  return Math.floor(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000,
  );
}
function toDateInput(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}
function monthStart(): number {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return epochDay(d);
}
function today(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return epochDay(d);
}

export default function ReportScreen() {
  const { receipts, settings, setMessage } = useStore();
  const lang = settings.uiLang;
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());

  const list = inRange(receipts, from, to);
  const summary = summarize(list, lang);

  function exportCsv() {
    const csv = receiptsToCsv(list, lang);
    const blob = new Blob([csv], { type: "text/csv" });
    downloadFile(
      blob,
      `${settings.mandirCode}-receipts-${toDateInput(from)}-to-${toDateInput(to)}.csv`,
    );
    setMessage(Str.exported);
  }

  return (
    <>
      <SimpleHeader title={Str.report.get(lang)} />
      <div className="screen-body">
        <div className="btn-row">
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="report-field-1">{Str.date.get(lang)} (from)</label>
            <input
              id="report-field-1"
              type="date"
              value={toDateInput(from)}
              onChange={(e) => setFrom(epochDay(new Date(e.target.value)))}
            />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="report-field-2">{Str.date.get(lang)} (to)</label>
            <input
              id="report-field-2"
              type="date"
              value={toDateInput(to)}
              onChange={(e) => setTo(epochDay(new Date(e.target.value)))}
            />
          </div>
        </div>

        <div className="total-row">
          <span>
            {Str.receipts.get(lang)} ({summary.count})
          </span>
          <span className="amount">{formatMoney(summary.totalPaise)}</span>
        </div>

        <div className="card">
          <div className="section-title">{Str.heads.get(lang)}</div>
          {Object.entries(summary.byHead).map(([name, paise]) => (
            <div key={name} className="row" style={{ padding: "6px 0" }}>
              <span>{name}</span>
              <span>{formatMoney(paise)}</span>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="section-title">{Str.paymentMode.get(lang)}</div>
          {Object.entries(summary.byMode).map(([name, paise]) => (
            <div key={name} className="row" style={{ padding: "6px 0" }}>
              <span>{name}</span>
              <span>{formatMoney(paise)}</span>
            </div>
          ))}
        </div>

        <button className="btn btn-primary" onClick={exportCsv}>
          <Icon name="download" size={18} />
          {Str.exportAll.get(lang)}
        </button>
      </div>
    </>
  );
}
