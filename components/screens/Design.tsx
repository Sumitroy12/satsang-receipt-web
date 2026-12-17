"use client";
import { useState } from "react";
import { LANGS, LangCode, langLabel } from "../../lib/core/lang";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import { Designs, resolveDesign } from "../../lib/ui/layout";
import SimpleHeader from "../ui/SimpleHeader";
import TemplePhotoSettings from "../TemplePhotoSettings";
import { currentCollection } from "../../lib/data/gateway";

async function signatureImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(
      1,
      800 / image.naturalWidth,
      300 / image.naturalHeight,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is unavailable.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    if (png.length <= 60000) return png;
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      if (jpeg.length <= 60000) return jpeg;
    }
    throw new Error("Choose a smaller signature image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Shows or hides the mandir photo in the English design and in every language that has its own. */
function withPhoto(designs: Designs, show: boolean): Designs {
  const next: Designs = { ...designs, en: resolveDesign(designs, "en") };
  for (const l of LANGS) {
    const own = next[l];
    if (own) next[l] = { ...own, photos: own.photos.map((p) => (p.id === 0 ? { ...p, show } : p)) };
  }
  return next;
}

export default function DesignScreen({
  firstRun = false,
}: {
  firstRun?: boolean;
}) {
  const { settings, updateSettings, tab, back, canGoBack } = useStore();
  const [editLang, setEditLang] = useState<LangCode>("en");
  const [signatureBusy, setSignatureBusy] = useState(false);
  const [signatureError, setSignatureError] = useState("");
  const lang = settings.uiLang;

  async function onSignature(file: File) {
    setSignatureError("");
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setSignatureError("Choose a PNG, JPG or WebP image smaller than 5 MB.");
      return;
    }
    setSignatureBusy(true);
    try {
      const dataUrl = await signatureImage(file);
      await updateSettings((s) => ({ ...s, signatureDataUrl: dataUrl }));
    } catch {
      setSignatureError("Unable to save the signature. Please try again.");
    } finally {
      setSignatureBusy(false);
    }
  }

  return (
    <>
      <SimpleHeader
        title={
          firstRun ? Str.firstRunTitle.get(lang) : Str.mandirDesign.get(lang)
        }
        onBack={firstRun ? undefined : canGoBack ? back : undefined}
      />
      <div className="screen-body">
        <TemplePhotoSettings />
        {firstRun && <div className="hint">{Str.firstRunHint.get(lang)}</div>}
        <div className="field">
          <label>Fill in</label>
          <div className="chip-row">
            {LANGS.map((l) => (
              <button
                key={l}
                className={`chip ${editLang === l ? "chip-active" : ""}`}
                onClick={() => setEditLang(l)}
              >
                {langLabel(l)}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="design-field-1">{Str.mandirName.get(lang)}</label>
          <input
            id="design-field-1"
            readOnly={Boolean(currentCollection()) && editLang === "en"}
            value={settings.mandirName.exact(editLang)}
            onChange={(e) =>
              updateSettings((s) => ({
                ...s,
                mandirName: s.mandirName.with(editLang, e.target.value),
              }))
            }
          />
        </div>
        {editLang === "en" && currentCollection() && (
          <p className="hint">
            The mandir name, central code and area are configured by the
            administrator on the collection dashboard.
          </p>
        )}
        <div className="field">
          <label htmlFor="design-field-2">{Str.greeting.get(lang)}</label>
          <input
            id="design-field-2"
            value={settings.greeting.exact(editLang)}
            onChange={(e) =>
              updateSettings((s) => ({
                ...s,
                greeting: s.greeting.with(editLang, e.target.value),
              }))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="design-field-3">{Str.footer.get(lang)}</label>
          <input
            id="design-field-3"
            value={settings.footer.exact(editLang)}
            onChange={(e) =>
              updateSettings((s) => ({
                ...s,
                footer: s.footer.with(editLang, e.target.value),
              }))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="design-field-4">{Str.message.get(lang)}</label>
          <textarea
            id="design-field-4"
            rows={3}
            value={settings.message.exact(editLang)}
            onChange={(e) =>
              updateSettings((s) => ({
                ...s,
                message: s.message.with(editLang, e.target.value),
              }))
            }
          />
          <span className="hint">{Str.placeholders.get(lang)}</span>
        </div>
        <div className="field">
          <label htmlFor="design-field-5">{Str.address.get(lang)}</label>
          <textarea
            id="design-field-5"
            rows={2}
            value={settings.address.exact(editLang)}
            onChange={(e) =>
              updateSettings((s) => ({
                ...s,
                address: s.address.with(editLang, e.target.value),
              }))
            }
          />
        </div>

        <div className="field signature-upload">
          <label htmlFor="design-field-7">{Str.signature.get(lang)}</label>
          {settings.signatureDataUrl && (
            <div className="signature-preview">
              <img
                src={settings.signatureDataUrl}
                alt="Current receipt signature"
              />
            </div>
          )}
          <input
            id="design-field-7"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={signatureBusy}
            aria-describedby="signature-upload-hint"
            onChange={(e) =>
              e.target.files?.[0] && onSignature(e.target.files[0])
            }
          />
          <span className="hint" id="signature-upload-hint">
            {signatureBusy
              ? "Saving signature…"
              : "PNG, JPG or WebP · up to 5 MB. Use a clear signature on a plain background."}
          </span>
          {signatureError && (
            <p className="inline-alert" role="alert">
              {signatureError}
            </p>
          )}
        </div>

        <Toggle
          label="Greeting and Thakur line at the top"
          value={settings.showInvocation}
          onChange={(v) => updateSettings((s) => ({ ...s, showInvocation: v }))}
        />
        {/* The same switch as the playground's photo, for every language. */}
        <Toggle
          label={Str.showPhoto.get(lang)}
          value={resolveDesign(settings.designs, "en").photos.some((p) => p.id === 0 && p.show)}
          onChange={(show) => updateSettings((s) => ({ ...s, designs: withPhoto(s.designs, show) }))}
        />
        <Toggle
          label={Str.showWords.get(lang)}
          value={settings.showWords}
          onChange={(v) => updateSettings((s) => ({ ...s, showWords: v }))}
        />
        <Toggle
          label={Str.showAddress.get(lang)}
          value={settings.showAddress}
          onChange={(v) => updateSettings((s) => ({ ...s, showAddress: v }))}
        />
        <Toggle
          label={Str.showSignature.get(lang)}
          value={settings.showSignature}
          onChange={(v) => updateSettings((s) => ({ ...s, showSignature: v }))}
        />

        {firstRun && (
          <button
            className="btn btn-primary"
            disabled={!settings.mandirName.en.trim()}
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

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="switch-row">
      <span>{label}</span>
      <button
        className={`switch ${value ? "on" : ""}`}
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
      >
        <span className="knob" />
      </button>
    </div>
  );
}
