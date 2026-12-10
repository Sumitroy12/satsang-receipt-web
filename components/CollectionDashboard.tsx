"use client";
import { useEffect, useState } from "react";
import { CollectionRegister, gatewayRequest } from "../lib/data/gateway";
import Brand from "./ui/Brand";
import Icon from "./ui/Icon";
import Sheet from "./ui/Sheet";

type EditRegister = Pick<
  CollectionRegister,
  "name" | "mandirName" | "mandirCode" | "area" | "status"
> & { id?: string; creationId?: string };
const blank: EditRegister = {
  name: "Arghya collection",
  mandirName: "",
  mandirCode: "",
  area: "",
  status: "open",
};
export default function CollectionDashboard({
  isAdmin,
  onOpen,
}: {
  isAdmin: boolean;
  onOpen: (register: CollectionRegister) => void;
}) {
  const [registers, setRegisters] = useState<CollectionRegister[]>([]);
  const [loaded, setLoaded] = useState(false),
    [error, setError] = useState("");
  const [status, setStatus] = useState<"open" | "closed">("open");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<EditRegister | null>(null);
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState("");
  async function load() {
    setError("");
    try {
      setRegisters(await gatewayRequest<CollectionRegister[]>("/collections"));
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to load collection registers.",
      );
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function save() {
    if (!editing || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const updated = await gatewayRequest<CollectionRegister>(
        "/collections",
        editing,
      );
      setRegisters((list) => [
        ...list.filter((r) => r.id !== updated.id),
        updated,
      ]);
      setEditing(null);
      setStatus(updated.status);
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : "Unable to save the register.",
      );
    } finally {
      setSaving(false);
    }
  }
  const visible = registers.filter(
    (r) =>
      r.status === status &&
      `${r.name} ${r.mandirName} ${r.mandirCode} ${r.area}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="collection-dashboard">
      <header className="collection-heading">
        <Brand />
        <div className="collection-intro">
          <h1>Collection registers</h1>
          <p>
            Open the Sri Mandir register you are collecting for. Its mandir,
            area and receipt series stay selected until you change registers.
          </p>
        </div>
        {isAdmin && (
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditing({ ...blank, creationId: crypto.randomUUID() });
              setSaveError("");
            }}
          >
            <Icon name="plus" size={17} />
            New collection register
          </button>
        )}
      </header>
      <div className="collection-filters">
        <div className="chip-row" role="group" aria-label="Collection status">
          <button
            className={`chip ${status === "open" ? "chip-active" : ""}`}
            aria-pressed={status === "open"}
            onClick={() => setStatus("open")}
          >
            Ongoing collections
          </button>
          <button
            className={`chip ${status === "closed" ? "chip-active" : ""}`}
            aria-pressed={status === "closed"}
            onClick={() => setStatus("closed")}
          >
            Closed registers
          </button>
        </div>
        <div className="field search-field">
          <Icon name="search" size={18} />
          <input
            type="search"
            aria-label="Find a mandir or central code"
            placeholder="Find mandir, area or code"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {error && (
        <div className="inline-alert" role="alert">
          {error}
          <button className="text-btn" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {!loaded && (
        <p className="hint" role="status">
          Loading collection registers…
        </p>
      )}
      {loaded && !error && !visible.length && (
        <section className="card empty-state">
          <Icon name="receipt" size={34} />
          <h2>
            {query
              ? "No matching register"
              : status === "open"
                ? "No ongoing collection"
                : "No closed registers"}
          </h2>
          <p>
            {isAdmin
              ? "Create a collection register with the mandir’s central code, or reopen an existing register."
              : "The administrator will open a register when a collection begins."}
          </p>
        </section>
      )}
      <div className="collection-grid">
        {visible.map((register) => (
          <article className="collection-card" key={register.id}>
            <div className="collection-card-top">
              <span className="mandir-code">{register.mandirCode || "SR"}</span>
              <span
                className={`collection-state ${register.status === "open" ? "status-sent" : "status-pending"}`}
              >
                <span className="status-dot" />
                {register.status === "open"
                  ? "Collection ongoing"
                  : "Closed · view only"}
              </span>
            </div>
            <h2>{register.mandirName}</h2>
            <p className="collection-title">{register.name}</p>
            {register.area && (
              <p className="collection-area">{register.area}</p>
            )}
            <div className="collection-card-actions">
              <button
                className="btn btn-primary"
                onClick={() => onOpen(register)}
              >
                {register.status === "open" ? "Open register" : "View register"}
                <Icon name="chevron" size={16} />
              </button>
              {isAdmin && (
                <button
                  className="btn btn-secondary btn-sm"
                  aria-label={`Manage ${register.mandirName} ${register.name}`}
                  onClick={() => {
                    setEditing(register);
                    setSaveError("");
                  }}
                >
                  Manage
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <Sheet
          title={
            editing.id
              ? "Manage collection register"
              : "New collection register"
          }
          onClose={() => {
            if (!saving) setEditing(null);
          }}
        >
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="field">
              <label htmlFor="collection-mandir-code">
                Central mandir code *
              </label>
              <input
                id="collection-mandir-code"
                value={editing.mandirCode}
                disabled={Boolean(editing.id)}
                maxLength={12}
                pattern="[A-Z][A-Z0-9]{1,11}"
                required
                placeholder="SVNCP or SCPNE"
                autoCapitalize="characters"
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    mandirCode: e.target.value.toUpperCase().replace(/\s/g, ""),
                  })
                }
              />
              <span className="hint">
                Use the existing central code. It identifies the mandir’s
                receipt series and cannot change later.
              </span>
            </div>
            <div className="field">
              <label htmlFor="collection-mandir-name">Sri Mandir name *</label>
              <input
                id="collection-mandir-name"
                value={editing.mandirName}
                maxLength={200}
                required
                placeholder="Sri Mandir, Chandrapur"
                onChange={(e) =>
                  setEditing({ ...editing, mandirName: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="collection-area">Area / locality</label>
              <input
                id="collection-area"
                value={editing.area}
                maxLength={200}
                placeholder="Collection area, if applicable"
                onChange={(e) =>
                  setEditing({ ...editing, area: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="collection-name">Register title *</label>
              <input
                id="collection-name"
                value={editing.name}
                maxLength={200}
                required
                onChange={(e) =>
                  setEditing({ ...editing, name: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="collection-state">Collection status</label>
              <select
                id="collection-state"
                value={editing.status}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    status: e.target.value as "open" | "closed",
                  })
                }
              >
                <option value="open">Ongoing — receipts can be saved</option>
                <option value="closed">
                  Closed — history remains available
                </option>
              </select>
            </div>
            {saveError && (
              <p className="inline-alert" role="alert">
                {saveError}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving register…" : "Save collection register"}
            </button>
          </form>
        </Sheet>
      )}
    </main>
  );
}
