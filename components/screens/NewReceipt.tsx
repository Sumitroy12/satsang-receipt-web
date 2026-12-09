"use client";
import { useState } from "react";
import { formatMoney } from "../../lib/core/money";
import { LANGS, langLabel } from "../../lib/core/lang";
import { previewReceipt } from "../../lib/data/repo";
import { PAY_MODES, payModeLabel, fieldOptions } from "../../lib/data/types";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { formHeads, totalPaise, validateDraft } from "../../lib/ui/draft";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";
import SimpleHeader from "../ui/SimpleHeader";

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function NewReceiptScreen() {
  const { draft, setDraft, heads, fields, settings, go, setPreview, setMessage, setBusy, busy } = useStore();
  const lang = settings.uiLang;
  const [saving, setSaving] = useState(false);
  const shownHeads = formHeads(draft, heads);
  const total = totalPaise(draft, heads);

  async function onPreview() {
    const result = validateDraft(draft, heads, fields);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setSaving(true);
    setBusy(true);
    try {
      const data = await previewReceipt(result.receipt);
      const { previewPngUrl } = await buildReceiptPdf({ data, settings, heads, counterfoil: false });
      setPreview({ input: result.receipt, data, previewPngUrl });
      go({ kind: "preview" });
    } catch (e) {
      console.error(e);
      setMessage(Str.failed);
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  return (
    <>
      <SimpleHeader title={draft.editId ? Str.editReceipt.get(lang) : Str.newReceipt.get(lang)} />
      <div className="screen-body">
        <div className="field">
          <label>{Str.receiptLanguage.get(lang)}</label>
          <div className="chip-row">
            {LANGS.map((l) => (
              <button key={l} className={`chip ${draft.lang === l ? "chip-active" : ""}`} onClick={() => setDraft((d) => ({ ...d, lang: l }))}>
                {langLabel(l)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>{Str.name.get(lang)} *</label>
          <input value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
        </div>
        <div className="field">
          <label>{Str.mobile.get(lang)}</label>
          <input
            type="tel"
            value={draft.phone}
            onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
            placeholder="+91 98765 43210"
          />
        </div>
        <div className="field">
          <label>{Str.address.get(lang)}</label>
          <textarea rows={2} value={draft.address} onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))} />
        </div>
        <div className="field">
          <label>{Str.date.get(lang)}</label>
          <input type="date" value={toDateInput(draft.date)} max={toDateInput(new Date())} onChange={(e) => setDraft((d) => ({ ...d, date: new Date(e.target.value) }))} />
        </div>

        <div className="section-title">{Str.heads.get(lang)}</div>
        <div className="card">
          {shownHeads.map((h) => (
            <div key={h.id} className="head-row">
              <span className="head-name">{h.nameHi || h.nameEn || h.nameBn}</span>
              <input
                inputMode="decimal"
                placeholder="0"
                value={draft.amounts[h.id] ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, amounts: { ...d.amounts, [h.id]: e.target.value } }))}
              />
            </div>
          ))}
        </div>
        <div className="total-row">
          <span>{Str.total.get(lang)}</span>
          <span className="amount">{formatMoney(total)}</span>
        </div>

        {fields
          .filter((f) => f.active)
          .map((f) => (
            <div className="field" key={f.id}>
              <label>
                {f.labelHi || f.labelEn || f.labelBn}
                {f.required ? " *" : ""}
              </label>
              {f.type === "CHOICE" ? (
                <select value={draft.extras[f.id] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, extras: { ...d.extras, [f.id]: e.target.value } }))}>
                  <option value="" />
                  {fieldOptions(f).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  inputMode={f.type === "NUMBER" ? "decimal" : "text"}
                  value={draft.extras[f.id] ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, extras: { ...d.extras, [f.id]: e.target.value } }))}
                />
              )}
            </div>
          ))}

        <div className="field">
          <label>{Str.paymentMode.get(lang)}</label>
          <div className="chip-row">
            {PAY_MODES.map((m) => (
              <button key={m} className={`chip ${draft.payMode === m ? "chip-active" : ""}`} onClick={() => setDraft((d) => ({ ...d, payMode: m }))}>
                {payModeLabel[m].get(lang)}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>{Str.refNo.get(lang)}</label>
          <input value={draft.refNo} onChange={(e) => setDraft((d) => ({ ...d, refNo: e.target.value }))} />
        </div>
        <div className="field">
          <label>{Str.note.get(lang)}</label>
          <textarea rows={2} value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
        </div>

        <button className="btn btn-primary" disabled={saving || busy} onClick={onPreview}>
          {saving ? <span className="spinner" /> : <Icon name="receipt" size={18} />}
          {!saving && Str.preview.get(lang)}
        </button>
      </div>
    </>
  );
}
