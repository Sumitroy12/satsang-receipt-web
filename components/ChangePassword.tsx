"use client";
import { FormEvent, useState } from "react";
import { gatewayRequest } from "../lib/data/gateway";

/** Every signed-in person can change their own password. No complexity rules; 5 wrong tries lock. */
export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", ok: false });
  const [shown, setShown] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== again) return setMessage({ text: "New passwords do not match.", ok: false });
    setBusy(true);
    setMessage({ text: "", ok: false });
    try {
      await gatewayRequest("/password", { current, next });
      setCurrent("");
      setNext("");
      setAgain("");
      setMessage({ text: "Password changed.", ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Unable to change the password.", ok: false });
    } finally {
      setBusy(false);
    }
  }

  /** Password box with a show/hide button. Browsers may fill saved passwords, so the current one starts empty. */
  const input = (id: string, label: string, value: string, set: (v: string) => void, autoComplete: string) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input id={id} type={shown ? "text" : "password"} required minLength={id === "pw-current" ? undefined : 4}
          maxLength={128} autoComplete={autoComplete} value={value} onChange={(e) => set(e.target.value)} />
        <button type="button" className="password-toggle" aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          {shown ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );

  return (
    <form className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }} onSubmit={submit}>
      <strong>Change password</strong>
      {input("pw-current", "Current password", current, setCurrent, "current-password")}
      {input("pw-new", "New password (at least 4 characters)", next, setNext, "new-password")}
      {input("pw-again", "New password again", again, setAgain, "new-password")}
      {message.text && (
        <p className={`inline-alert ${message.ok ? "success-alert" : ""}`} role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
      <button className="btn btn-secondary" disabled={busy}>Change password</button>
    </form>
  );
}
