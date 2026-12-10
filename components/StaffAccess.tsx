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
  role: "admin" | "staff";
}
export default function StaffAccess({ isOwner }: { isOwner: boolean }) {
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
  async function update(
    person: Staff,
    status: Staff["status"],
    role?: Staff["role"],
  ) {
    setBusy(person.id);
    setError("");
    try {
      await gatewayRequest("/staff", {
        id: person.id,
        status,
        ...(role ? { role } : {}),
      });
      setStaff((s) =>
        s.map((p) =>
          p.id === person.id ? { ...p, status, role: role || p.role } : p,
        ),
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
        {isOwner
          ? " You can also appoint administrators to approve staff requests and manage collection registers."
          : " Administrators can approve staff requests and manage collection registers."}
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
              {p.role === "admin" && " · Administrator"}
            </span>
          </div>
          <div className="btn-row">
            {p.status !== "active" && (isOwner || p.role !== "admin") && (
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
            {p.status === "active" && isOwner && (
              <button
                className="btn btn-secondary"
                disabled={busy !== null}
                onClick={() =>
                  update(p, "active", p.role === "admin" ? "staff" : "admin")
                }
              >
                {busy === p.id
                  ? "Updating…"
                  : p.role === "admin"
                    ? "Remove admin role"
                    : "Make admin"}
              </button>
            )}
            {p.status === "active" && (isOwner || p.role !== "admin") && (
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
