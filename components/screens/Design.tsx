"use client";
import { useState } from "react";
import { LANGS, LangCode, langLabel } from "../../lib/core/lang";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import SimpleHeader from "../ui/SimpleHeader";

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function DesignScreen({ firstRun = false }: { firstRun?: boolean }) {
  const { settings, updateSettings, tab, back, canGoBack } = useStore();
  const [editLang, setEditLang] = useState<LangCode>("hi");
  const lang = settings.uiLang;

  // ponytail: no image resize/compression before storing as a data URL. Add a canvas downscale
  // step if a phone photo turns out to bloat the backup file noticeably.
  async function onLogo(file: File) {
    const dataUrl = await readAsDataUrl(file);
    await updateSettings((s) => ({ ...s, logoDataUrl: dataUrl }));
  }
  async function onSignature(file: File) {
    const dataUrl = await readAsDataUrl(file);
    await updateSettings((s) => ({ ...s, signatureDataUrl: dataUrl }));
  }

  return (
    <>
      <SimpleHeader title={firstRun ? Str.firstRunTitle.get(lang) : Str.mandirDesign.get(lang)} onBack={firstRun ? undefined : canGoBack ? back : undefined} />
      <div className="screen-body">
        {firstRun && <div className="hint">{Str.firstRunHint.get(lang)}</div>}
        <div className="field">
          <label>Fill in</label>
          <div className="chip-row">
            {LANGS.map((l) => (
              <button key={l} className={`chip ${editLang === l ? "chip-active" : ""}`} onClick={() => setEditLang(l)}>
                {langLabel(l)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label>{Str.mandirName.get(lang)}</label>
          <input value={settings.mandirName.exact(editLang)} onChange={(e) => updateSettings((s) => ({ ...s, mandirName: s.mandirName.with(editLang, e.target.value) }))} />
        </div>
        <div className="field">
          <label>{Str.greeting.get(lang)}</label>
          <input value={settings.greeting.exact(editLang)} onChange={(e) => updateSettings((s) => ({ ...s, greeting: s.greeting.with(editLang, e.target.value) }))} />
        </div>
        <div className="field">
          <label>{Str.footer.get(lang)}</label>
          <input value={settings.footer.exact(editLang)} onChange={(e) => updateSettings((s) => ({ ...s, footer: s.footer.with(editLang, e.target.value) }))} />
        </div>
        <div className="field">
          <label>{Str.message.get(lang)}</label>
          <textarea rows={3} value={settings.message.exact(editLang)} onChange={(e) => updateSettings((s) => ({ ...s, message: s.message.with(editLang, e.target.value) }))} />
          <span className="hint">{Str.placeholders.get(lang)}</span>
        </div>
        <div className="field">
          <label>{Str.address.get(lang)}</label>
          <textarea rows={2} value={settings.address.exact(editLang)} onChange={(e) => updateSettings((s) => ({ ...s, address: s.address.with(editLang, e.target.value) }))} />
        </div>

        <div className="field">
          <label>{Str.logo.get(lang)}</label>
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && onLogo(e.target.files[0])} />
        </div>
        <div className="field">
          <label>{Str.signature.get(lang)}</label>
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && onSignature(e.target.files[0])} />
        </div>

        <Toggle label={Str.showPhoto.get(lang)} value={settings.showPhoto} onChange={(v) => updateSettings((s) => ({ ...s, showPhoto: v }))} />
        <Toggle label={Str.showWords.get(lang)} value={settings.showWords} onChange={(v) => updateSettings((s) => ({ ...s, showWords: v }))} />
        <Toggle label={Str.showAddress.get(lang)} value={settings.showAddress} onChange={(v) => updateSettings((s) => ({ ...s, showAddress: v }))} />
        <Toggle label={Str.showSignature.get(lang)} value={settings.showSignature} onChange={(v) => updateSettings((s) => ({ ...s, showSignature: v }))} />

        {firstRun && (
          <button
            className="btn btn-primary"
            disabled={!settings.mandirName.hi.trim()}
            onClick={() => {
              updateSettings((s) => ({ ...s, setupDone: true }));
              tab({ kind: "home" });
            }}
          >
            {Str.continue_.get(lang)}
          </button>
        )}
      </div>
    </>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="switch-row">
      <span>{label}</span>
      <button className={`switch ${value ? "on" : ""}`} onClick={() => onChange(!value)}>
        <span className="knob" />
      </button>
    </div>
  );
}
