"use client";
import { useRef, useState } from "react";
import { LANGS, langLabel } from "../../lib/core/lang";
import { receiptsToCsv } from "../../lib/core/report";
import {
  downloadBackup,
  readBackupFile,
  restoreBackup,
} from "../../lib/data/backup";
import { downloadFile } from "../../lib/share/sharing";
import {
  downloadTranslationModel,
  onTranslationProgress,
} from "../../lib/pdf/translate";
import { checkDevPin, sha256 } from "../../lib/ui/devPin";
import { Str } from "../../lib/ui/strings";
import { useStore } from "../store";
import Icon, { IconName } from "../ui/Icon";
import SimpleHeader from "../ui/SimpleHeader";
import Sheet from "../ui/Sheet";

export default function SettingsHome() {
  const {
    settings,
    updateSettings,
    receipts,
    refreshAll,
    go,
    setMessage,
    busy,
    setBusy,
  } = useStore();
  const lang = settings.uiLang;
  const restoreInput = useRef<HTMLInputElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [pinPrompt, setPinPrompt] = useState(false);
  const [pin, setPin] = useState("");
  const [changingPin, setChangingPin] = useState(false);
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPin2, setNewPin2] = useState("");

  async function onTranslate() {
    setDownloading(true);
    setProgress(0);
    const off = onTranslationProgress(setProgress);
    try {
      const ok = await downloadTranslationModel();
      setMessage(ok ? Str.translationReady : Str.translationFailed);
    } finally {
      off();
      setDownloading(false);
    }
  }

  async function onBackup() {
    setBusy(true);
    try {
      await downloadBackup();
      await updateSettings((s) => ({ ...s, lastBackupAt: Date.now() }));
      setMessage(Str.backupDone);
    } finally {
      setBusy(false);
    }
  }

  async function onRestoreFile(file: File) {
    setBusy(true);
    try {
      const data = await readBackupFile(file);
      await restoreBackup(data);
      await refreshAll();
      setMessage(Str.restoreDone);
    } catch (e) {
      console.error(e);
      setMessage(Str.restoreBad);
    } finally {
      setBusy(false);
    }
  }

  async function onPinSubmit() {
    if (await checkDevPin(pin, settings.devPinHash)) {
      setPinPrompt(false);
      setPin("");
      restoreInput.current?.click();
    } else {
      setMessage(Str.wrongPin);
    }
  }

  async function onChangePinSubmit() {
    if (!(await checkDevPin(oldPin, settings.devPinHash))) {
      setMessage(Str.wrongPin);
      return;
    }
    if (newPin.trim().length < 4) {
      setMessage(Str.pinTooShort);
      return;
    }
    if (newPin !== newPin2) {
      setMessage(Str.pinMismatch);
      return;
    }
    const hash = await sha256(newPin.trim());
    await updateSettings((s) => ({ ...s, devPinHash: hash }));
    setChangingPin(false);
    setOldPin("");
    setNewPin("");
    setNewPin2("");
    setMessage(Str.pinChanged);
  }

  function onExportAll() {
    const csv = receiptsToCsv(receipts, lang);
    downloadFile(
      new Blob([csv], { type: "text/csv" }),
      `all-receipts-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  return (
    <>
      <SimpleHeader title={Str.settings.get(lang)} />
      <div className="screen-body">
        <div className="field">
          <label>{Str.appLanguage.get(lang)}</label>
          <div className="chip-row">
            {LANGS.map((l) => (
              <button
                key={l}
                className={`chip ${lang === l ? "chip-active" : ""}`}
                onClick={() => updateSettings((s) => ({ ...s, uiLang: l }))}
              >
                {langLabel(l)}
              </button>
            ))}
          </div>
        </div>

        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", gap: 2 }}
        >
          <NavRow
            icon="print"
            label={Str.mandirDesign.get(lang)}
            onClick={() => go({ kind: "design" })}
          />
          <NavRow
            icon="receipt"
            label={Str.heads.get(lang)}
            hint={Str.headsManage.get(lang)}
            onClick={() => go({ kind: "heads" })}
          />
          <NavRow
            icon="edit"
            label={Str.fieldsManage.get(lang)}
            hint={Str.fieldsHint.get(lang)}
            onClick={() => go({ kind: "fields" })}
            isLast
          />
        </div>

        <div className="section-title">{Str.dataBackup.get(lang)}</div>
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <span className="hint">
            {Str.lastBackup.get(lang)}:{" "}
            {settings.lastBackupAt
              ? new Date(settings.lastBackupAt).toLocaleDateString()
              : Str.never.get(lang)}
          </span>
          <span className="hint">{Str.backupWhat.get(lang)}</span>
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={onBackup}
          >
            <Icon name="download" size={18} />
            {Str.backup.get(lang)}
          </button>
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => setPinPrompt(true)}
          >
            <Icon name="copy" size={18} />
            {Str.restore.get(lang)}
          </button>
          <input
            ref={restoreInput}
            type="file"
            accept="application/json"
            style={{ display: "none" }}
            onChange={(e) =>
              e.target.files?.[0] && onRestoreFile(e.target.files[0])
            }
          />
          <button className="btn btn-secondary" onClick={onExportAll}>
            <Icon name="download" size={18} />
            {Str.exportAll.get(lang)}
          </button>
          <button
            className="btn btn-sm"
            style={{
              width: "100%",
              background: "none",
              color: "var(--ink-muted)",
            }}
            onClick={() => setChangingPin(true)}
          >
            {Str.changePin.get(lang)}
          </button>
        </div>

        {pinPrompt && (
          <Sheet
            title={Str.restorePinTitle.get(lang)}
            onClose={() => {
              setPinPrompt(false);
              setPin("");
            }}
          >
            <p className="hint">{Str.restorePinHint.get(lang)}</p>
            <div className="field">
              <input
                type="password"
                inputMode="numeric"
                autoFocus
                aria-label={Str.restorePinTitle.get(lang)}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onPinSubmit()}
              />
            </div>
            <button className="btn btn-primary" onClick={onPinSubmit}>
              {Str.continue_.get(lang)}
            </button>
          </Sheet>
        )}

        {changingPin && (
          <Sheet
            title={Str.changePin.get(lang)}
            onClose={() => {
              setChangingPin(false);
              setOldPin("");
              setNewPin("");
              setNewPin2("");
            }}
          >
            <div className="field">
              <label htmlFor="settingshome-field-1">
                {Str.currentPin.get(lang)}
              </label>
              <input
                id="settingshome-field-1"
                type="password"
                inputMode="numeric"
                autoFocus
                value={oldPin}
                onChange={(e) => setOldPin(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="settingshome-field-2">
                {Str.newPin.get(lang)}
              </label>
              <input
                id="settingshome-field-2"
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="settingshome-field-3">
                {Str.confirmPin.get(lang)}
              </label>
              <input
                id="settingshome-field-3"
                type="password"
                inputMode="numeric"
                value={newPin2}
                onChange={(e) => setNewPin2(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onChangePinSubmit()}
              />
            </div>
            <button className="btn btn-primary" onClick={onChangePinSubmit}>
              {Str.save.get(lang)}
            </button>
          </Sheet>
        )}

        <div className="section-title">{Str.translation.get(lang)}</div>
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <span className="hint">{Str.translationHint.get(lang)}</span>
          {downloading && (
            <div className="progress-bar">
              <div
                className="fill"
                style={{ transform: `scaleX(${progress})` }}
              />
            </div>
          )}
          <button
            className="btn btn-secondary"
            disabled={downloading}
            onClick={onTranslate}
          >
            {downloading
              ? Str.translationDownloading.get(lang)
              : Str.translation.get(lang)}
          </button>
        </div>
      </div>
    </>
  );
}

function NavRow({
  icon,
  label,
  hint,
  onClick,
  isLast,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onClick: () => void;
  isLast?: boolean;
}) {
  return (
    <button
      className="nav-row"
      style={{
        padding: "12px 0",
        borderBottom: isLast ? "none" : "1px solid var(--line)",
      }}
      onClick={onClick}
    >
      <div className="nav-icon">
        <Icon name={icon} size={19} />
      </div>
      <div className="nav-text">
        <div>{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <span className="chevron">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}
