"use client";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { markOpened, markSent } from "../../lib/data/repo";
import { buildMessage, canShareFiles, downloadFile, shareFile } from "../../lib/share/sharing";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

export default function SentScreen({ id }: { id: number }) {
  const { receipts, settings, heads, setMessage, tab, refreshReceipts, busy, setBusy } = useStore();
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
      const { pdfBlob } = await buildReceiptPdf({ data: data!, settings, heads, counterfoil: false });
      const text = buildMessage(data!.receipt, settings);
      const file = new File([pdfBlob], await filename(""), { type: "application/pdf" });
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
      const { pdfBlob } = await buildReceiptPdf({ data: data!, settings, heads, counterfoil: false });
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
      <SimpleHeader title={data.receipt.receiptNo} onBack={() => tab({ kind: "home" })} />
      <div className="screen-body">
        <div className="card" style={{ gap: 10, display: "flex", flexDirection: "column" }}>
          <strong>{Str.askSent.get(lang)}</strong>
          <span>{data.receipt.donorName}</span>
          <span className="hint">{Str.askSentWhy.get(lang)}</span>
          <button className="btn btn-primary" onClick={onYes}>
            {Str.markSent.get(lang)}
          </button>
          <button className="btn btn-secondary" onClick={() => tab({ kind: "home" })}>
            {Str.later.get(lang)}
          </button>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={send}>
          {Str.sendWhatsApp.get(lang)}
        </button>
        <button className="btn btn-secondary" disabled={busy} onClick={download}>
          {Str.downloadPdf.get(lang)}
        </button>
      </div>
    </>
  );
}
