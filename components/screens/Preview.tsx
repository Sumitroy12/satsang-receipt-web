"use client";
import { useEffect, useState } from "react";
import { LANGS, langLabel } from "../../lib/core/lang";
import { previewReceipt, saveReceipt } from "../../lib/data/repo";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

export default function PreviewScreen() {
  const { preview, setPreview, settings, heads, draft, setDraft, go, setMessage, setBusy, busy } = useStore();
  const lang = settings.uiLang;
  const [url, setUrl] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (!preview?.pdfBlob) return;
    const u = URL.createObjectURL(preview.pdfBlob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [preview?.pdfBlob]);

  if (!preview) {
    go({ kind: "newReceipt" });
    return null;
  }

  async function switchLang(l: typeof draft.lang) {
    if (l === draft.lang) return;
    setSwitching(true);
    try {
      const input = { ...preview!.input, lang: l };
      const data = await previewReceipt(input);
      const pdfBlob = await buildReceiptPdf({ data, settings, heads, counterfoil: false });
      setPreview({ input, data, pdfBlob });
      setDraft((d) => ({ ...d, lang: l }));
    } catch (e) {
      console.error(e);
      setMessage(Str.pdfFailed);
    } finally {
      setSwitching(false);
    }
  }

  async function onSave() {
    setBusy(true);
    try {
      const saved = await saveReceipt(preview!.input);
      setPreview(null);
      setDraft((d) => ({ ...d, editId: null }));
      go({ kind: "sent", id: saved.receipt.id });
    } catch (e) {
      console.error(e);
      setMessage(Str.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SimpleHeader title={Str.previewTitle.get(lang)} onBack={() => go({ kind: "newReceipt" })} />
      <div className="screen-body">
        <div className="chip-row">
          {LANGS.map((l) => (
            <button key={l} className={`chip ${draft.lang === l ? "chip-active" : ""}`} onClick={() => switchLang(l)}>
              {langLabel(l)}
            </button>
          ))}
        </div>
        <div className="pdf-frame">{switching ? <div className="hint" style={{ padding: 40, textAlign: "center" }}>…</div> : url && <img src={url} alt="receipt preview" />}</div>
        <button className="btn btn-primary" disabled={busy || switching} onClick={onSave}>
          {busy ? <span className="spinner" /> : Str.save.get(lang)}
        </button>
      </div>
    </>
  );
}
