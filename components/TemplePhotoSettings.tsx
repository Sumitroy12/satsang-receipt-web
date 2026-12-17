"use client";
import { useState } from "react";
import { useStore } from "./store";
import { Str } from "../lib/ui/strings";
import TemplePhoto from "./ui/TemplePhoto";

export async function compressPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024)
    throw new Error("Choose an image smaller than 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(
      1,
      1200 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Photo processing is unavailable.");
    ctx.fillStyle = "#fdf3e1";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55, 0.4, 0.25]) {
      const photo = canvas.toDataURL("image/jpeg", quality);
      if (photo.length <= 170000) return photo;
    }
    throw new Error(
      "Choose a smaller image so it can be shared with the register.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
export default function TemplePhotoSettings() {
  const { settings, updateSettings } = useStore();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lang = settings.uiLang;
  async function save(photo: string) {
    await updateSettings((s) => ({ ...s, templePhotoDataUrl: photo }));
  }
  return (
    <section className="card photo-settings">
      <h2>{Str.templePhoto.get(lang)}</h2>
      <p className="hint">{Str.templePhotoHint.get(lang)}</p>
      <TemplePhoto photo={settings.templePhotoDataUrl} />
      <div className="field">
        <label htmlFor="temple-photo-file">{Str.choosePhoto.get(lang)}</label>
        <input
          id="temple-photo-file"
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setBusy(true);
            setError("");
            try {
              await save(await compressPhoto(file));
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Unable to upload the photo.",
              );
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      {busy && (
        <p className="hint" role="status">
          {Str.savingPhoto.get(lang)}
        </p>
      )}
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
      {settings.templePhotoDataUrl && (
        <button
          className="btn btn-secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await save("");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Unable to reset photo.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {Str.defaultTemplePhoto.get(lang)}
        </button>
      )}
    </section>
  );
}
