"use client";
import { FormEvent, useEffect, useState } from "react";
import BotCheck from "./BotCheck";
import Brand from "./ui/Brand";
import Icon from "./ui/Icon";
import StaffAccess from "./StaffAccess";
import { gatewayRequest } from "../lib/data/gateway";
import {
  cloudEnabled,
  cloudRequest,
  cloudSignIn,
  cloudSignOut,
  hasCloudSession,
  pendingCloudSaves,
  retryCloudSave,
  watchCloudSession,
} from "../lib/data/cloud";

type Identity = { role: "admin" | "staff"; name: string; email: string };
export default function CloudGate({ children }: { children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verificationToken, setVerificationToken] = useState("");
  const [verificationReset, setVerificationReset] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [showStaff, setShowStaff] = useState(false);
  const [pending, setPending] = useState<
    Awaited<ReturnType<typeof pendingCloudSaves>>
  >([]);
  const [version, setVersion] = useState(0);
  async function refreshPending() {
    setPending(await pendingCloudSaves());
  }
  useEffect(() => {
    if (!cloudEnabled) return;
    const update = () => {
      setSignedIn(hasCloudSession());
      setConnected(null);
      setIdentity(null);
      setError("");
      setShowStaff(false);
    };
    return watchCloudSession(update);
  }, []);
  useEffect(() => {
    if (!cloudEnabled || !signedIn) return;
    let active = true;
    Promise.all([
      cloudRequest<{ driveConnected: boolean }>("/status"),
      gatewayRequest<Identity>("/me"),
    ])
      .then(([status, me]) => {
        if (active) {
          setConnected(status.driveConnected);
          setIdentity(me);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    const updatePending = () => {
      refreshPending().catch((e) => {
        if (active) setError(e.message);
      });
    };
    updatePending();
    window.addEventListener("focus", updatePending);
    window.addEventListener("cloud-outbox", updatePending);
    return () => {
      active = false;
      window.removeEventListener("focus", updatePending);
      window.removeEventListener("cloud-outbox", updatePending);
    };
  }, [signedIn, version]);
  if (!cloudEnabled) return children;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (register && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      if (register) {
        const result = await gatewayRequest<{ message: string }>("/register", {
          name,
          email,
          password,
          turnstileToken: verificationToken,
        });
        setNotice(result.message);
        setRegister(false);
        setPassword("");
        setConfirmPassword("");
      } else {
        await cloudSignIn(password, verificationToken, email.trim());
        setPassword("");
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to continue. Please try again.",
      );
    } finally {
      setBusy(false);
      setVerificationToken("");
      setVerificationReset((v) => v + 1);
    }
  }
  async function retry(id: string) {
    setBusy(true);
    setError("");
    try {
      await retryCloudSave(id);
      await refreshPending();
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  }
  function switchMode() {
    setRegister((v) => !v);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmPassword("");
    setVerificationToken("");
    setVerificationReset((v) => v + 1);
  }
  if (!signedIn)
    return (
      <main className="auth-page">
        <header className="auth-header">
          <Brand />
          <span>Satsang Sri Mandir</span>
        </header>
        <div className="auth-layout">
          <section className="auth-story">
            <h1>
              A little care.
              <br />A clear <em>record.</em>
            </h1>
            <p>
              Every contribution, thoughtfully recorded. Your mandir’s receipts,
              together in one place.
            </p>
            <div className="auth-feature">
              <Icon name="receipt" size={21} />
              <div>
                <strong>One register for your mandir</strong>
                <p>Find and manage receipts across staff devices.</p>
              </div>
            </div>
            <div className="auth-feature">
              <Icon name="users" size={21} />
              <div>
                <strong>Your team, with approved access</strong>
                <p>Staff accounts are approved by the mandir administrator.</p>
              </div>
            </div>
          </section>
          <section className="auth-card" aria-labelledby="auth-title">
            <h2 id="auth-title">
              {register ? "Join your mandir team" : "Welcome back"}
            </h2>
            <p>
              {register
                ? "Create a staff account. Your administrator will approve your access."
                : "Sign in to your receipt register."}
            </p>
            <form className="auth-form" onSubmit={submit}>
              {notice && (
                <div className="inline-alert success-alert" role="status">
                  {notice}
                </div>
              )}
              {error && (
                <div className="inline-alert" role="alert">
                  {error}
                </div>
              )}
              {register && (
                <div className="field">
                  <label htmlFor="staff-name">Full name</label>
                  <input
                    id="staff-name"
                    autoComplete="name"
                    value={name}
                    maxLength={100}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="Your name"
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="staff-email">Email address</label>
                <input
                  id="staff-email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  maxLength={254}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label htmlFor="staff-password">Password</label>
                <div className="password-control">
                  <input
                    id="staff-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={register ? 12 : undefined}
                    maxLength={register ? 128 : 200}
                    placeholder={
                      register
                        ? "At least 12 characters"
                        : "Enter your password"
                    }
                    aria-describedby={register ? "password-hint" : undefined}
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {register && (
                  <span className="hint" id="password-hint">
                    Use 12 or more characters. Keep this different from your
                    Google password.
                  </span>
                )}
              </div>
              {register && (
                <div className="field">
                  <label htmlFor="confirm-password">Confirm password</label>
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    maxLength={128}
                    placeholder="Enter your password again"
                  />
                </div>
              )}
              <div className="bot-check">
                <BotCheck
                  onToken={setVerificationToken}
                  reset={verificationReset}
                />
              </div>
              <button
                className="btn btn-primary"
                disabled={busy || !verificationToken}
              >
                {busy ? (
                  <>
                    <span className="spinner" />
                    {register ? "Creating account…" : "Signing in…"}
                  </>
                ) : (
                  <>
                    {register ? "Create staff account" : "Sign in"}
                    <Icon name="chevron" size={16} />
                  </>
                )}
              </button>
            </form>
            <div className="auth-switch">
              {register ? "Already have an account?" : "New to the team?"}{" "}
              <button type="button" disabled={busy} onClick={switchMode}>
                {register ? "Sign in" : "Register as staff"}
              </button>
            </div>
          </section>
        </div>
        <footer className="auth-footer">
          <span>Satsang Sri Mandir · Shared receipt register</span>
          <span>वन्दे पुरुषोत्तमम् · जय गुरु</span>
        </footer>
      </main>
    );
  if (connected !== true)
    return (
      <main className="connection-page">
        <div className="connection-card">
          <Brand />
          <h1>Opening your register</h1>
          <p>
            {connected === false
              ? "The shared register is awaiting setup. Receipts cannot be saved yet."
              : "Connecting to your mandir’s shared receipts…"}
          </p>
          {error ? (
            <p className="inline-alert" role="alert">
              {error}
            </p>
          ) : (
            <div className="progress-bar" aria-label="Connecting">
              <div className="fill" style={{ transform: "scaleX(.6)" }} />
            </div>
          )}
          <div className="btn-row">
            <button
              className="btn btn-primary"
              onClick={() => setVersion((v) => v + 1)}
            >
              Try again
            </button>
            <button className="btn btn-secondary" onClick={cloudSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </main>
    );
  return (
    <>
      <header className="cloud-toolbar">
        <div className="cloud-toolbar-inner">
          <span className="connection-state">
            <span className="connection-dot" />
            Shared register{" "}
            <span className="toolbar-identity">· {identity?.name}</span>
          </span>
          <div className="toolbar-actions">
            {identity?.role === "admin" && (
              <button
                className="text-btn"
                aria-expanded={showStaff}
                onClick={() => setShowStaff((v) => !v)}
              >
                Staff access
              </button>
            )}
            <button
              className="text-btn"
              onClick={() => {
                setError("");
                setVersion((v) => v + 1);
              }}
              aria-label="Refresh register"
            >
              <Icon name="refresh" size={14} /> Refresh
            </button>
            <button className="text-btn" onClick={cloudSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      {showStaff && identity?.role === "admin" && <StaffAccess />}
      {pending.length > 0 && (
        <section className="pending-panel" aria-label="Pending saves">
          <h2>
            {pending.length} pending {pending.length === 1 ? "save" : "saves"}
          </h2>
          <p>Retry the existing save to avoid creating a duplicate.</p>
          {pending.map((p) => (
            <button
              className="btn btn-sm"
              key={p.requestId}
              disabled={busy}
              onClick={() => retry(p.requestId)}
            >
              Retry: {p.row.receipt.donorName}
            </button>
          ))}
        </section>
      )}
      {error && (
        <p className="inline-alert toolbar-error" role="alert">
          {error}
        </p>
      )}
      <div key={version}>{children}</div>
    </>
  );
}
