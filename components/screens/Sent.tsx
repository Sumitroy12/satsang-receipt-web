"use client";
import { formatMoney } from "../../lib/core/money";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { markOpened, markSent } from "../../lib/data/repo";
import {
  buildMessage,
  canShareFiles,
  downloadFile,
  shareFile,
} from "../../lib/share/sharing";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon from "../ui/Icon";
import SimpleHeader from "../ui/SimpleHeader";

export default function SentScreen({ id }: { id: number }) {
  const {
    receipts,
    settings,
    heads,
    setMessage,
    tab,
    refreshReceipts,
    busy,
    setBusy,
  } = useStore();
  const lang = settings.uiLang;
  const data = receipts.find((r) => r.receipt.id === id);

  if (!data) {
    tab({ kind: "home" });
    return null;
  }

  async function filename(suffix: string) {
    return `${data!.receipt.receiptNo.replace(/\//g, "-")}-${data!.receipt.lang}${suffix}.pdf`;
  }

  async function send() {
    setBusy(true);
    try {
      const { pdfBlob } = await buildReceiptPdf({
        data: data!,
        settings,
        heads,
        counterfoil: false,
      });
      const text = buildMessage(data!.receipt, settings);
      const file = new File([pdfBlob], await filename(""), {
        type: "application/pdf",
      });
      if (canShareFiles()) {
        const ok = await shareFile(file, text);
        if (ok) await markOpened(id);
      } else {
        downloadFile(pdfBlob, file.name);
        setMessage(Str.whatsappMissingAttach);
      }
      await refreshReceipts();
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
      const { pdfBlob } = await buildReceiptPdf({
        data: data!,
        settings,
        heads,
        counterfoil: false,
      });
      downloadFile(pdfBlob, await filename(""));
    } catch (e) {
      console.error(e);
      setMessage(Str.pdfFailed);
    } finally {
      setBusy(false);
    }
  }

  async function onYes() {
    await markSent(id);
    await refreshReceipts();
    tab({ kind: "home" });
  }

  return (
    <>
      <SimpleHeader
        title={data.receipt.receiptNo}
        onBack={() => tab({ kind: "home" })}
      />
      <div className="screen-body">
        <div
          className="card"
          style={{
            gap: 4,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
          }}
        >
          <div
            className="receipt-avatar"
            style={{ width: 52, height: 52, fontSize: 19, marginBottom: 6 }}
          >
            {data.receipt.donorName.trim().slice(0, 1).toUpperCase() || "?"}
          </div>
          <strong style={{ fontSize: 17 }}>{data.receipt.donorName}</strong>
          <span className="hint">{formatMoney(data.receipt.amountPaise)}</span>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={send}>
          {busy ? <span className="spinner" /> : <Icon name="send" size={18} />}
          {Str.sendWhatsApp.get(lang)}
        </button>
        <button
          className="btn btn-secondary"
          disabled={busy}
          onClick={download}
        >
          <Icon name="download" size={18} />
          {Str.downloadPdf.get(lang)}
        </button>
        <div
          className="card"
          style={{ gap: 10, display: "flex", flexDirection: "column" }}
        >
          <strong>{Str.askSent.get(lang)}</strong>
          <span className="hint">{Str.askSentWhy.get(lang)}</span>
          <button className="btn btn-secondary" onClick={onYes}>
            <Icon name="check" size={18} />
            {Str.markSent.get(lang)}
          </button>
          <button
            className="btn btn-sm"
            style={{
              width: "100%",
              background: "none",
              color: "var(--ink-muted)",
            }}
            onClick={() => tab({ kind: "home" })}
          >
            {Str.later.get(lang)}
          </button>
        </div>
      </div>
    </>
  );
}
