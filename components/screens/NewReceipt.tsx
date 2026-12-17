"use client";
import { useState } from "react";
import { formatMoney } from "../../lib/core/money";
import { LANGS, langLabel } from "../../lib/core/lang";
import { previewReceipt } from "../../lib/data/repo";
import {
  PAY_MODES,
  payModeLabel,
  fieldOptions,
  headName,
  fieldLabel,
} from "../../lib/data/types";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { formHeads, totalPaise, validateDraft } from "../../lib/ui/draft";
import { isShown, resolveDesign } from "../../lib/ui/layout";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";
import SimpleHeader from "../ui/SimpleHeader";

function toDateInput(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export default function NewReceiptScreen() {
  const {
    draft,
    setDraft,
    heads,
    fields,
    settings,
    go,
    setPreview,
    setMessage,
    setBusy,
    busy,
  } = useStore();
  const lang = settings.uiLang;
  const [saving, setSaving] = useState(false);
  // The form is the receipt's own design: a field is asked for only if it is printed on this receipt.
  const design = resolveDesign(settings.designs, draft.lang);
  const printable = fields.filter((f) => f.active && f.onPdf);
  const extraKeys = printable.map((f) => ({ key: `f:${f.id}`, atSignature: f.atSignature }));
  const visibleExtras = printable.filter((f) => isShown(design, `f:${f.id}`, extraKeys));
  const shows = {
    address: isShown(design, "address", extraKeys),
    phone: isShown(design, "phone", extraKeys),
    ref: isShown(design, "ref", extraKeys),
    note: isShown(design, "note", extraKeys),
    mode: isShown(design, "mode", extraKeys),
  };
  /** The name the playground gives an element, in this receipt's language. */
  const L = (key: string, fallback: string) => design.labels[key] || fallback;
  const anyPayment = shows.mode || shows.ref || shows.note;
  const shownHeads = formHeads(draft, heads);
  const total = totalPaise(draft, heads);
  async function onPreview() {
    if (saving || busy) return;
    // Hidden parts are not kept: they are cleared, and their requirements do not apply.
    const clean = {
      ...draft,
      phone: shows.phone ? draft.phone : "",
      address: shows.address ? draft.address : "",
      refNo: shows.ref ? draft.refNo : "",
      note: shows.note ? draft.note : "",
      payMode: shows.mode ? draft.payMode : ("CASH" as const),
    };
    const result = validateDraft(clean, heads, visibleExtras);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setSaving(true);
    setBusy(true);
    try {
      const data = await previewReceipt(result.receipt);
      const { previewPngUrl } = await buildReceiptPdf({
        data,
        settings,
        heads,
        counterfoil: true,
      });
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
      <SimpleHeader
        title={
          draft.editId ? Str.editReceipt.get(lang) : Str.newReceipt.get(lang)
        }
      />
      <div className="screen-body">
        <form
          className="form-layout"
          onSubmit={(e) => {
            e.preventDefault();
            onPreview();
          }}
        >
          <div className="form-stack">
            <section className="form-section" aria-labelledby="donor-title">
              <h2 id="donor-title">{Str.donorDetails.get(lang)}</h2>
              <div className="field-grid">
                <div className="field field-full">
                  <label htmlFor="donor-name">{Str.name.get(lang)} *</label>
                  <input
                    id="donor-name"
                    autoComplete="name"
                    value={draft.name}
                    required
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, name: e.target.value }))
                    }
                  />
                </div>
                {shows.phone && (
                  <div className="field">
                    <label htmlFor="donor-phone">{L("phone", Str.mobile.get(lang))}</label>
                    <input
                      id="donor-phone"
                      type="tel"
                      autoComplete="tel"
                      value={draft.phone}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, phone: e.target.value }))
                      }
                      placeholder="+91"
                    />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="donation-date">{Str.date.get(lang)}</label>
                  <input
                    id="donation-date"
                    type="date"
                    required
                    value={toDateInput(draft.date)}
                    max={toDateInput(new Date())}
                    onChange={(e) => {
                      if (e.target.value)
                        setDraft((d) => ({
                          ...d,
                          date: new Date(e.target.value),
                        }));
                    }}
                  />
                </div>
                {shows.address && (
                  <div className="field field-full">
                    <label htmlFor="donor-address">{L("address", Str.address.get(lang))}</label>
                    <textarea
                      id="donor-address"
                      rows={2}
                      autoComplete="street-address"
                      value={draft.address}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, address: e.target.value }))
                      }
                    />
                  </div>
                )}
                {visibleExtras.map((f) => (
                  <div className="field" key={f.id}>
                    <label htmlFor={`extra-${f.id}`}>
                      {L(`f:${f.id}`, fieldLabel(f).get(lang))}
                      {f.required ? " *" : ""}
                    </label>
                    {f.type === "CHOICE" ? (
                      <select
                        id={`extra-${f.id}`}
                        required={f.required}
                        value={draft.extras[f.id] ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            extras: { ...d.extras, [f.id]: e.target.value },
                          }))
                        }
                      >
                        <option value="" />
                        {fieldOptions(f).map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`extra-${f.id}`}
                        required={f.required}
                        inputMode={f.type === "NUMBER" ? "decimal" : "text"}
                        value={draft.extras[f.id] ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            extras: { ...d.extras, [f.id]: e.target.value },
                          }))
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            </section>
            <section className="form-section" aria-labelledby="payment-title">
              <h2 id="payment-title">{Str.paymentDetails.get(lang)}</h2>
              {shows.mode && (
              <div className="field">
                <label id="pay-mode-label">{L("mode", Str.paymentMode.get(lang))}</label>
                <div
                  className="chip-row"
                  role="group"
                  aria-labelledby="pay-mode-label"
                >
                  {PAY_MODES.map((m) => (
                    <button
                      type="button"
                      key={m}
                      className={`chip ${draft.payMode === m ? "chip-active" : ""}`}
                      aria-pressed={draft.payMode === m}
                      onClick={() => setDraft((d) => ({ ...d, payMode: m }))}
                    >
                      {payModeLabel[m].get(lang)}
                    </button>
                  ))}
                </div>
              </div>
              )}
              {shows.ref && (
              <div className="field">
                <label htmlFor="payment-ref">{L("ref", Str.refNo.get(lang))}</label>
                <input
                  id="payment-ref"
                  value={draft.refNo}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, refNo: e.target.value }))
                  }
                />
              </div>
              )}
              {shows.note && (
              <div className="field">
                <label htmlFor="donation-note">{L("note", Str.note.get(lang))}</label>
                <textarea
                  id="donation-note"
                  rows={2}
                  value={draft.note}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, note: e.target.value }))
                  }
                />
              </div>
              )}
              {!anyPayment && <p className="hint">{Str.noPaymentFields.get(lang)}</p>}
            </section>
          </div>
          <aside className="form-aside">
            <section className="form-section" aria-labelledby="heads-title">
              <h2 id="heads-title">{Str.heads.get(lang)}</h2>
              <div>
                {shownHeads.map((h) => (
                  <div className="head-row" key={h.id}>
                    <label className="head-name" htmlFor={`amount-${h.id}`}>
                      {headName(h).get(lang)}
                    </label>
                    <div className="amount-input">
                      <span aria-hidden="true">₹</span>
                      <input
                        id={`amount-${h.id}`}
                        inputMode="decimal"
                        placeholder="0"
                        value={draft.amounts[h.id] ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            amounts: { ...d.amounts, [h.id]: e.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="total-row">
                <span>{Str.total.get(lang)}</span>
                <output className="amount" aria-live="polite">
                  {formatMoney(total)}
                </output>
              </div>
            </section>
            <section className="form-section">
              <div className="field">
                <label id="receipt-lang-label">
                  {Str.receiptLanguage.get(lang)}
                </label>
                <div
                  className="chip-row"
                  role="group"
                  aria-labelledby="receipt-lang-label"
                >
                  {LANGS.map((l) => (
                    <button
                      type="button"
                      key={l}
                      className={`chip ${draft.lang === l ? "chip-active" : ""}`}
                      aria-pressed={draft.lang === l}
                      onClick={() => setDraft((d) => ({ ...d, lang: l }))}
                    >
                      {langLabel(l)}
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <div className="form-actions">
              <button
                className="btn btn-primary"
                disabled={saving || busy}
                type="submit"
              >
                {saving ? (
                  <span className="spinner" />
                ) : (
                  <Icon name="receipt" size={18} />
                )}
                {Str.preview.get(lang)}
              </button>
              <p>{Str.centralNumberHint.get(lang)}</p>
            </div>
          </aside>
        </form>
      </div>
    </>
  );
}
