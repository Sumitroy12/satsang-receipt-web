"use client";
import { useState } from "react";
import { LANGS, LangCode, Text3, langLabel } from "../../lib/core/lang";
import { normalizePhone } from "../../lib/core/phone";
import { cancelReceipt, changeLang, changePhone, setReceiptDeleted } from "../../lib/data/repo";
import { useIsAdmin } from "../CloudGate";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import {
  buildMessage,
  canShareFiles,
  downloadFile,
  shareFile,
} from "../../lib/share/sharing";
import { formatMoney } from "../../lib/core/money";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";
import SimpleHeader from "../ui/SimpleHeader";
import Sheet from "../ui/Sheet";
import { currentCollection } from "../../lib/data/gateway";

export default function ReceiptDetail({ id }: { id: number }) {
  const {
    receipts,
    settings,
    heads,
    setMessage,
    tab,
    go,
    editReceipt,
    copyFromReceipt,
    refreshReceipts,
    busy,
    setBusy,
  } = useStore();
  const lang = settings.uiLang;
  const closed = currentCollection()?.status === "closed";
  const data = receipts.find((r) => r.receipt.id === id);
  const [sheet, setSheet] = useState<"cancel" | "phone" | null>(null);
  // The WhatsApp text language: Hindi unless changed here; it does not follow the receipt language.
  const [msgLang, setMsgLang] = useState<LangCode>("hi");
  const isAdmin = useIsAdmin();
  const [reason, setReason] = useState("");
  const [newPhone, setNewPhone] = useState("");

  if (!data) {
    tab({ kind: "receipts" });
    return null;
  }
  const r = data.receipt;

  async function onLang(l: typeof r.lang) {
    if (l === r.lang) return;
    await changeLang(id, l);
    await refreshReceipts();
  }

  async function withPdf(counterfoil: boolean) {
    const built = await buildReceiptPdf({
      data: data!,
      settings,
      heads,
      counterfoil,
    });
    return built.pdfBlob;
  }

  async function send() {
    setBusy(true);
    try {
      const pdfBlob = await withPdf(false);
      const text = buildMessage(r, settings, msgLang);
      const fileName = `${r.receiptNo.replace(/\//g, "-")}-${r.lang}.pdf`;
      const file = new File([pdfBlob], fileName, { type: "application/pdf" });
      if (r.phone) {
        // Opens the donor's WhatsApp chat with the message filled in. The web cannot attach the PDF to that chat,
        // so it is saved here and attached with the 📎 button.
        downloadFile(pdfBlob, fileName);
        window.open(`https://wa.me/${r.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`, "_blank");
        setMessage(Str.attachReceiptHint);
        return;
      }
      if (canShareFiles()) await shareFile(file, text);
      else {
        downloadFile(pdfBlob, fileName);
        setMessage(Str.whatsappMissingAttach);
      }
    } catch (e) {
      console.error(e);
      setMessage(Str.shareFailed);
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    try {
      const pdfBlob = await withPdf(false);
      downloadFile(pdfBlob, `${r.receiptNo.replace(/\//g, "-")}-${r.lang}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    setBusy(true);
    try {
      const pdfBlob = await withPdf(true);
      const url = URL.createObjectURL(pdfBlob);
      window.open(url, "_blank");
    } finally {
      setBusy(false);
    }
  }

  async function toggleDeleted() {
    const deleted = !r.deletedAt;
    if (deleted && !window.confirm(Str.confirmDeleteReceipt.get(lang))) return;
    try {
      await setReceiptDeleted(id, deleted);
      await refreshReceipts();
    } catch (e) {
      console.error(e);
      setMessage(e instanceof Error ? new Text3(e.message) : Str.failed);
    }
  }

  async function confirmCancel() {
    if (!reason.trim()) {
      setMessage(Str.needReason);
      return;
    }
    await cancelReceipt(id, reason);
    await refreshReceipts();
    setSheet(null);
  }

  async function confirmPhone() {
    const normalized = newPhone.trim() ? normalizePhone(newPhone) : null;
    if (newPhone.trim() && !normalized) {
      setMessage(Str.badPhone);
      return;
    }
    await changePhone(id, normalized);
    await refreshReceipts();
    setSheet(null);
  }

  return (
    <>
      <SimpleHeader title={r.receiptNo} />
      <div className="screen-body">
        <div
          className="card"
          style={{ display: "flex", gap: 14, alignItems: "flex-start" }}
        >
          <div
            className="receipt-avatar"
            style={{ width: 48, height: 48, fontSize: 18 }}
          >
            {r.donorName.trim().slice(0, 1).toUpperCase() || "?"}
          </div>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 3,
            }}
          >
            <div className="row">
              <strong>{r.donorName}</strong>
              <span
                className={`meta ${r.status === "CANCELLED" ? "status-cancelled" : r.sendState === "SENT_CONFIRMED" ? "status-sent" : "status-pending"}`}
              >
                <span className="status-dot" />
                {r.deletedAt
                  ? Str.deletedReceipt.get(lang)
                  : r.status === "CANCELLED"
                  ? Str.cancelled.get(lang)
                  : (r.sendState === "SENT_CONFIRMED"
                      ? Str.sent
                      : Str.pending
                    ).get(lang)}
              </span>
            </div>
            <span style={{ fontWeight: 700, fontSize: 17 }}>
              {formatMoney(r.amountPaise)}
            </span>
            <span className="hint">{r.phone ?? Str.noPhone.get(lang)}</span>
            {r.address && <span className="hint">{r.address}</span>}
          </div>
        </div>

        <div className="field">
          <label>{Str.receiptLanguage.get(lang)}</label>
          <div className="chip-row">
            {LANGS.map((l) => (
              <button
                key={l}
                className={`chip ${r.lang === l ? "chip-active" : ""}`}
                onClick={() => onLang(l)}
                disabled={closed}
              >
                {langLabel(l)}
              </button>
            ))}
          </div>
        </div>

        {r.status === "ACTIVE" && !closed && (
          <div className="field">
            <label>{Str.messageLanguage.get(lang)}</label>
            <div className="chip-row">
              {LANGS.map((l) => (
                <button
                  key={l}
                  className={`chip ${msgLang === l ? "chip-active" : ""}`}
                  aria-pressed={msgLang === l}
                  onClick={() => setMsgLang(l)}
                >
                  {langLabel(l)}
                </button>
              ))}
            </div>
          </div>
        )}
        {r.status === "ACTIVE" && !closed && (
          <button className="btn btn-primary" disabled={busy} onClick={send}>
            {busy ? (
              <span className="spinner" />
            ) : (
              <Icon name="send" size={18} />
            )}
            {Str.sendWhatsApp.get(lang)}
          </button>
        )}
        <div className="btn-row">
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={download}
          >
            <Icon name="download" size={17} />
            {Str.downloadPdf.get(lang)}
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={print}>
            <Icon name="print" size={17} />
            {Str.print.get(lang)}
          </button>
        </div>
        <div className="btn-row">
          {r.status === "ACTIVE" && !closed && (
            <button
              className="btn btn-secondary"
              onClick={() => editReceipt(data)}
            >
              <Icon name="edit" size={17} />
              {Str.editReceipt.get(lang)}
            </button>
          )}
          <button
            className="btn btn-secondary"
            disabled={closed}
            onClick={() => copyFromReceipt(data)}
          >
            <Icon name="copy" size={17} />
            {Str.newFromThis.get(lang)}
          </button>
        </div>
        {r.status === "ACTIVE" && !closed && (
          <button
            className="btn btn-secondary"
            onClick={() => {
              setNewPhone(r.phone ?? "");
              setSheet("phone");
            }}
          >
            <Icon name="phone" size={17} />
            {Str.changeNumber.get(lang)}
          </button>
        )}
        {isAdmin && (
          <button className="btn btn-danger" onClick={toggleDeleted}>
            <Icon name="cancel" size={17} />
            {(r.deletedAt ? Str.restoreReceipt : Str.deleteReceipt).get(lang)}
          </button>
        )}
        {r.status === "ACTIVE" && !r.deletedAt && !closed && (
          <button className="btn btn-danger" onClick={() => setSheet("cancel")}>
            <Icon name="cancel" size={17} />
            {Str.cancelReceipt.get(lang)}
          </button>
        )}
      </div>

      {sheet === "cancel" && (
        <Sheet
          title={Str.cancelReceipt.get(lang)}
          onClose={() => setSheet(null)}
        >
          <p className="hint">{Str.cancelWarn.get(lang)}</p>
          <div className="field">
            <label htmlFor="receiptdetail-field-1">
              {Str.cancelReason.get(lang)}
            </label>
            <input
              id="receiptdetail-field-1"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <button className="btn btn-danger" onClick={confirmCancel}>
            {Str.yes.get(lang)}
          </button>
        </Sheet>
      )}
      {sheet === "phone" && (
        <Sheet
          title={Str.changeNumber.get(lang)}
          onClose={() => setSheet(null)}
        >
          <div className="field">
            <input
              type="tel"
              aria-label={Str.mobile.get(lang)}
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" onClick={confirmPhone}>
            {Str.save.get(lang)}
          </button>
        </Sheet>
      )}
    </>
  );
}
