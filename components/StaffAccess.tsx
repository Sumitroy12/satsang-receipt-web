"use client";
import { useEffect, useState } from "react";
import { gatewayRequest } from "../lib/data/gateway";
import Icon from "./ui/Icon";
interface Staff {
  id: string;
  name: string;
  email: string;
  status: "pending" | "active" | "rejected" | "disabled";
  created: number;
}
export default function StaffAccess() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    gatewayRequest<Staff[]>("/staff")
      .then(setStaff)
      .catch((e) => setError(e.message))
      .finally(() => setLoaded(true));
  }, []);
  async function update(person: Staff, status: Staff["status"]) {
    setBusy(person.id);
    setError("");
    try {
      await gatewayRequest("/staff", { id: person.id, status });
      setStaff((s) =>
        s.map((p) => (p.id === person.id ? { ...p, status } : p)),
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to update staff access.",
      );
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="staff-panel" aria-labelledby="staff-title">
      <h2 id="staff-title">Staff access</h2>
      <p>
        Approve people you recognise. Approved staff can view and manage the
        mandir’s receipts and settings.
      </p>
      {error && (
        <div className="inline-alert" role="alert">
          {error}
        </div>
      )}
      {!loaded && <p role="status">Loading staff accounts…</p>}
      {loaded && !staff.length && !error && (
        <div className="empty-state">
          <Icon name="users" size={30} />
          <h3>No staff requests yet</h3>
          <p>
            Ask staff to select “Register as staff” on the sign-in page. Their
            requests will appear here.
          </p>
        </div>
      )}
      {staff.map((p) => (
        <div className="staff-account" key={p.id}>
          <div>
            <strong>{p.name}</strong>
            <p>{p.email}</p>
            <span className="staff-status">
              {p.status === "pending" ? "Waiting for approval" : p.status}
            </span>
          </div>
          <div className="btn-row">
            {p.status !== "active" && (
              <button
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={() => update(p, "active")}
              >
                {busy === p.id ? "Updating…" : "Approve access"}
              </button>
            )}
            {p.status === "pending" && (
              <button
                className="btn btn-secondary"
                disabled={busy !== null}
                onClick={() => update(p, "rejected")}
              >
                Decline
              </button>
            )}
            {p.status === "active" && (
              <button
                className="btn btn-danger"
                disabled={busy !== null}
                onClick={() => update(p, "disabled")}
              >
                {busy === p.id ? "Updating…" : "Disable access"}
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
