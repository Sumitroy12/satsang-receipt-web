"use client";
import type { ReceiptWithItems } from "./types";
export const gatewayUrl = "https://satsang-receipt-api.satsang-sumitroy.workers.dev";
export const turnstileSitekey = "0x4AAAAAAGnUQ6pgW4TmQKFZ";
const sessionKey = "satsang-staff-session";
let cursor: string | null = null;
const rows = new Map<number, ReceiptWithItems>();
export function gatewaySignedIn() { return typeof window !== "undefined" && Boolean(sessionStorage.getItem(sessionKey)); }
export function gatewaySignOut() {
  const token = sessionStorage.getItem(sessionKey);
  sessionStorage.removeItem(sessionKey); cursor = null; rows.clear(); window.dispatchEvent(new Event("cloud-session"));
  if (token) fetch(gatewayUrl + "/logout", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) }).catch(() => {});
}
export async function gatewayRequest<T>(path: string, body?: unknown): Promise<T> {
  const token = sessionStorage.getItem(sessionKey);
  const response = await fetch(gatewayUrl + path, { method: body === undefined ? "GET" : "POST", headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(45000) });
  const data = await response.json();
  if (!response.ok) { if (response.status === 401 && path !== "/login" && path !== "/register") gatewaySignOut(); throw new Error(data.error || "Shared register is unavailable"); }
  return data;
}
export async function gatewaySignIn(password: string, turnstileToken: string, email = "") {
  const result = await gatewayRequest<{ token: string }>("/login", { password, turnstileToken, email });
  sessionStorage.setItem(sessionKey, result.token); window.dispatchEvent(new Event("cloud-session"));
}
export async function gatewayReceipts() {
  const result = await gatewayRequest<{rows:ReceiptWithItems[];cursor:string|null}>("/receipts" + (cursor ? "?since=" + encodeURIComponent(cursor) : ""));
  for (const row of result.rows) rows.set(row.receipt.id, row);
  cursor = result.cursor;
  return [...rows.values()].sort((a,b) => b.receipt.id - a.receipt.id);
}
