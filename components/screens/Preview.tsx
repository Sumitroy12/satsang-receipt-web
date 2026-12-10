"use client";
import { useState } from "react";
import { LANGS, langLabel } from "../../lib/core/lang";
import { previewReceipt, saveReceipt } from "../../lib/data/repo";
import { buildReceiptPdf } from "../../lib/pdf/buildReceiptPdf";
import { Str } from "../../lib/ui/strings";
import { Text3 } from "../../lib/core/lang";
import { cloudEnabled } from "../../lib/data/cloud";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

export default function PreviewScreen() {
  const { preview, setPreview, settings, heads, draft, setDraft, go, setMessage, setBusy, busy, refreshReceipts } = useStore();
  const lang = settings.uiLang;
  const [switching, setSwitching] = useState(false);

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
      const { previewPngUrl } = await buildReceiptPdf({ data, settings, heads, counterfoil: true });
      setPreview({ input, data, previewPngUrl });
      setDraft((d) => ({ ...d, lang: l }));
    } catch (e) {
      console.error(e);
      setMessage(Str.pdfFailed);
    } finally {
      setSwitching(false);
    }
  }

  async function onSave() {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await saveReceipt(preview!.input);
      await refreshReceipts();
      setPreview(null);
      setDraft((d) => ({ ...d, editId: null }));
      go({ kind: "sent", id: saved.receipt.id });
    } catch (e) {
      console.error(e);
      setMessage(cloudEnabled && e instanceof Error ? new Text3(e.message) : Str.failed);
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
        <div className="pdf-frame">
          {switching ? <div className="hint" style={{ padding: 40, textAlign: "center" }}>…</div> : <img src={preview.previewPngUrl} alt="receipt preview" />}
        </div>
        <button className="btn btn-primary" disabled={busy || switching} onClick={onSave}>
          {busy ? <span className="spinner" /> : Str.save.get(lang)}
        </button>
      </div>
    </>
  );
}
