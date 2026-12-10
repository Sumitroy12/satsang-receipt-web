"use client";
import { FormEvent, useEffect, useState } from "react";
import BotCheck from "./BotCheck";
import { cloudEnabled, cloudRequest, cloudSignIn, cloudSignOut, hasCloudSession, pendingCloudSaves, retryCloudSave, watchCloudSession } from "../lib/data/cloud";

export default function CloudGate({ children }: { children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  const [password, setPassword] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [verificationReset, setVerificationReset] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof pendingCloudSaves>>>([]);
  const [version, setVersion] = useState(0);
  async function refreshPending() { setPending(await pendingCloudSaves()); }
  useEffect(() => {
    if (!cloudEnabled) return;
    const update = () => { setSignedIn(hasCloudSession()); setConnected(null); setError(""); };
    return watchCloudSession(update);
  }, []);
  useEffect(() => {
    if (!cloudEnabled || !signedIn) return;
    cloudRequest<{ driveConnected: boolean }>("/status").then(r => setConnected(r.driveConnected)).catch(e => setError(e.message));
    refreshPending().catch(e => setError(e.message));
    window.addEventListener("focus", refreshPending);
    window.addEventListener("cloud-outbox", refreshPending);
    return () => { window.removeEventListener("focus", refreshPending); window.removeEventListener("cloud-outbox", refreshPending); };
  }, [signedIn, version]);
  if (!cloudEnabled) return children;
  async function signIn(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await cloudSignIn(password, verificationToken); setPassword(""); } catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed"); } finally { setBusy(false); setVerificationToken(""); setVerificationReset(v => v + 1); }
  }
  async function retry(id: string) {
    setBusy(true); setError("");
    try { await retryCloudSave(id); await refreshPending(); setVersion(v => v + 1); } catch(e) { setError(e instanceof Error ? e.message : "Retry failed"); } finally { setBusy(false); }
  }
  if (!signedIn) return <main className="screen-body"><h1>Mandir staff sign in</h1><p>Use the shared staff password to open the receipt register.</p><form onSubmit={signIn}><label htmlFor="staff-password">Staff password</label><input id="staff-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /><BotCheck onToken={setVerificationToken} reset={verificationReset} /><button className="btn btn-primary" disabled={busy || !verificationToken}>Sign in</button></form>{error && <p role="alert">{error}</p>}</main>;
  if (connected !== true) return <main className="screen-body"><h1>Shared receipt register</h1><p>{connected === false ? "The shared register is awaiting setup. Receipts cannot be saved yet." : "Connecting to the shared register…"}</p>{error && <p role="alert">{error}</p>}<button className="btn" onClick={() => setVersion(v => v + 1)}>Check again</button><button className="btn" onClick={cloudSignOut}>Sign out</button></main>;
  return <><aside className="screen-body" style={{ paddingBottom: 0 }}><div className="chip-row"><span>Shared receipt register</span><button className="chip" onClick={() => { refreshPending(); setVersion(v => v + 1); }}>Refresh register</button><button className="chip" onClick={cloudSignOut}>Sign out</button></div>{pending.length > 0 && <section aria-label="Pending saves"><h2>Pending saves</h2><p>Retry the existing save to avoid creating a duplicate.</p>{pending.map(p => <button className="btn" key={p.requestId} disabled={busy} onClick={() => retry(p.requestId)}>Retry: {p.row.receipt.donorName}</button>)}</section>}{error && <p role="alert">{error}</p>}</aside><div key={version}>{children}</div></>;
}
