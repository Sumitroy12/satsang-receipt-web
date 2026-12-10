"use client";
import { useEffect, useState } from "react";
import { langLabel } from "../lib/core/lang";
import {
  downloadTranslationModel,
  isTranslationModelReady,
  translationDownloadState,
  onTranslationProgress,
  TranslationLanguage,
} from "../lib/pdf/translate";
import { Str } from "../lib/ui/strings";
import { useStore } from "./store";
import Icon from "./ui/Icon";
export default function TranslationPacks() {
  const { settings } = useStore();
  const lang = settings.uiLang;
  const [downloading, setDownloading] = useState<TranslationLanguage | null>(
    null,
  );
  const [ready, setReady] = useState(() => ({
    hi: isTranslationModelReady("hi"),
    bn: isTranslationModelReady("bn"),
  }));
  const [progress, setProgress] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    const sync = () => {
      const hi = translationDownloadState("hi"),
        bn = translationDownloadState("bn");
      setReady({ hi: hi.ready, bn: bn.ready });
      setDownloading(hi.downloading ? "hi" : bn.downloading ? "bn" : null);
      setProgress(
        hi.downloading ? hi.progress : bn.downloading ? bn.progress : 0,
      );
    };
    const offHi = onTranslationProgress(sync, "hi"),
      offBn = onTranslationProgress(sync, "bn");
    sync();
    return () => {
      offHi();
      offBn();
    };
  }, []);
  async function download(target: TranslationLanguage) {
    setDownloading(target);
    setProgress(0);
    setError("");
    const off = onTranslationProgress(setProgress, target);
    try {
      const ok = await downloadTranslationModel(target);
      setReady((r) => ({ ...r, [target]: ok }));
      if (!ok) setError(Str.translationFailed.get(lang));
    } finally {
      off();
      setDownloading(null);
    }
  }
  return (
    <section className="card translation-packs">
      <h2>{Str.translationPacks.get(lang)}</h2>
      <p className="hint">{Str.translationPacksHint.get(lang)}</p>
      <p className="hint">
        Hindi and Bengali download automatically after sign-in, one at a time.
        You can also download or retry each pack here.
      </p>
      {(["hi", "bn"] as TranslationLanguage[]).map((target) => (
        <div className="translation-pack" key={target}>
          <div>
            <strong>English → {langLabel(target)}</strong>
            <p className="hint">
              {ready[target]
                ? Str.translationReady.get(lang)
                : "~29 MB · " + Str.optional.get(lang)}
            </p>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            disabled={downloading !== null || ready[target]}
            onClick={() => download(target)}
          >
            <Icon name={ready[target] ? "check" : "download"} size={16} />
            {downloading === target
              ? Str.translationDownloading.get(lang)
              : ready[target]
                ? Str.translationReady.get(lang)
                : Str.downloadPack.get(lang)}
          </button>
        </div>
      ))}
      {downloading && (
        <div className="download-progress">
          <progress
            max={1}
            value={progress}
            aria-label={`Downloading ${langLabel(downloading)} translation`}
          />
          <span role="status">
            {Str.translationDownloading.get(lang)} {Math.round(progress * 100)}%
          </span>
        </div>
      )}
      {error && (
        <p className="inline-alert" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
