"use client";
import { FormEvent, useEffect, useState, createContext, useContext } from "react";
import BotCheck from "./BotCheck";
import Brand from "./ui/Brand";
import Icon from "./ui/Icon";
import StaffAccess from "./StaffAccess";
import TemplePhoto from "./ui/TemplePhoto";
import {
  CollectionRegister,
  gatewayRequest,
  selectCollection,
  currentCollection,
  setCurrentUserName,
} from "../lib/data/gateway";
import CollectionDashboard from "./CollectionDashboard";
import { autoDownloadTranslationModels } from "../lib/pdf/translate";
import {
  cloudEnabled,
  cloudRequest,
  cloudSignIn,
  cloudSignOut,
  hasCloudSession,
  pendingCloudSaves,
  retryCloudSave,
  discardCloudSave,
  watchCloudSession,
} from "../lib/data/cloud";

type Identity = {
  role: "admin" | "staff";
  isOwner?: boolean;
  name: string;
  email: string;
};
/** True for administrators (and for a local, single-user build). */
export const AdminContext = createContext(!cloudEnabled);
export const useIsAdmin = () => useContext(AdminContext);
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
  const [templePhoto, setTemplePhoto] = useState("");
  const [activeRegister, setActiveRegister] =
    useState<CollectionRegister | null>(null);
  useEffect(() => {
    if (!signedIn) document.documentElement.lang = "en";
    gatewayRequest<{ templePhotoDataUrl?: string }>("/branding")
      .then((data) => setTemplePhoto(data.templePhotoDataUrl || ""))
      .catch(() => {});
  }, [signedIn]);
  useEffect(() => {
    if (identity) void autoDownloadTranslationModels();
  }, [identity]);
  async function refreshPending() {
    setPending(await pendingCloudSaves());
  }
  useEffect(() => {
    if (!cloudEnabled) return;
    const update = () => {
      setSignedIn(hasCloudSession());
      selectCollection(null);
      setActiveRegister(null);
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
      gatewayRequest<CollectionRegister[]>("/collections"),
    ])
      .then(([status, me, registers]) => {
        if (active) {
          setConnected(status.driveConnected);
          setIdentity(me);
          setCurrentUserName(me.name);
          setActiveRegister((previous) => {
            if (!previous) return null;
            const current = registers.find(
              (register) => register.id === previous.id,
            );
            if (current) selectCollection(current);
            return current || null;
          });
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
  // The register on screen is the one requests must go to, even if the module holding it reloaded.
  if (activeRegister && currentCollection()?.id !== activeRegister.id)
    selectCollection(activeRegister);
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
  async function retryAll() {
    setBusy(true);
    setError("");
    try {
      for (const p of pending) await retryCloudSave(p.requestId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry failed");
    } finally {
      await refreshPending().catch(() => undefined);
      setVersion((v) => v + 1);
      setBusy(false);
    }
  }
  async function discard(id: string, donor: string) {
    if (!window.confirm(`Discard the unsent save for ${donor}? It cannot be undone.`)) return;
    await discardCloudSave(id);
    await refreshPending().catch((e) => setError(e.message));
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
  async function forgot() {
    setError("");
    setNotice("");
    if (!email.trim() || !verificationToken) {
      setError("Enter your email and complete the verification first.");
      return;
    }
    setBusy(true);
    try {
      const result = await gatewayRequest<{ message: string }>("/forgot", {
        email: email.trim(),
        turnstileToken: verificationToken,
      });
      setNotice(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to send the request.");
    } finally {
      setBusy(false);
      setVerificationToken("");
      setVerificationReset((v) => v + 1);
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
        {process.env.NEXT_PUBLIC_LOCAL_REVIEW === "true" && (
          <div className="local-preview-banner">
            Local preview · test data only
          </div>
        )}
        <header className="auth-header">
          <Brand />
          <span>Satsang Sri Mandir</span>
        </header>
        <div className="auth-layout">
          <section className="auth-story">
            <p className="satsang-greeting">Bande Purushottamam · Joyguru</p>
            <h1>
              Satsang
              <br />
              <em>Sri Mandir</em>
            </h1>
            <p>A record of every offering, in the spirit of seva.</p>
            <TemplePhoto photo={templePhoto} />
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
                    minLength={register ? 4 : undefined}
                    maxLength={register ? 128 : 200}
                    placeholder={
                      register
                        ? "At least 4 characters"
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
                    At least 4 characters. 5 wrong attempts lock the account.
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
            {!register && (
              <div className="auth-switch">
                <button type="button" disabled={busy} onClick={forgot}>
                  Forgot password?
                </button>
              </div>
            )}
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
      {process.env.NEXT_PUBLIC_LOCAL_REVIEW === "true" && (
        <div className="local-preview-banner" role="status">
          Local preview · test data only · live receipts are not affected
        </div>
      )}
      <header className="cloud-toolbar">
        <div className="cloud-toolbar-inner">
          <span className="connection-state">
            <span className="connection-dot" />
            {activeRegister
              ? `${activeRegister.mandirCode} · ${activeRegister.name}`
              : "Collection dashboard"}{" "}
            <span className="toolbar-identity">· {identity?.name}</span>
          </span>
          <div className="toolbar-actions">
            {activeRegister && (
              <button
                className="text-btn"
                onClick={() => {
                  selectCollection(null);
                  setActiveRegister(null);
                }}
              >
                All registers
              </button>
            )}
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
      {showStaff && identity?.role === "admin" && (
        <StaffAccess isOwner={Boolean(identity.isOwner)} />
      )}
      {pending.length > 0 && (
        <section className="pending-panel" aria-label="Pending saves">
          <h2>
            {pending.length} pending {pending.length === 1 ? "save" : "saves"}
          </h2>
          <p>Retry the existing save to avoid creating a duplicate.</p>
          <button className="btn btn-sm" disabled={busy} onClick={retryAll}>
            Retry all
          </button>
          {pending.map((p) => (
            <span key={p.requestId}>
              <button
                className="btn btn-sm"
                disabled={busy}
                onClick={() => retry(p.requestId)}
              >
                Retry ({p.row.receipt.mandirCode || "SR"}):{" "}
                {p.row.receipt.donorName}
              </button>
              <button
                className="text-btn"
                disabled={busy}
                onClick={() => discard(p.requestId, p.row.receipt.donorName)}
              >
                Discard
              </button>
            </span>
          ))}
        </section>
      )}
      {error && (
        <p className="inline-alert toolbar-error" role="alert">
          {error}
        </p>
      )}
      {activeRegister ? (
        <>
          <div className="active-register-bar">
            <span>
              {activeRegister.mandirName}
              {activeRegister.area ? ` · ${activeRegister.area}` : ""}
            </span>
            {activeRegister.status === "closed" && (
              <strong>Closed · view only</strong>
            )}
          </div>
          <AdminContext.Provider value={identity?.role === "admin"}>
            <div key={`${activeRegister.id}:${version}`}>{children}</div>
          </AdminContext.Provider>
        </>
      ) : (
        <CollectionDashboard
          key={version}
          isAdmin={identity?.role === "admin"}
          onOpen={(register) => {
            selectCollection(register);
            setActiveRegister(register);
            setError("");
          }}
        />
      )}
    </>
  );
}
