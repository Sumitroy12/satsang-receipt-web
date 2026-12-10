"use client";
import type { ReceiptWithItems } from "./types";
export interface CollectionRegister {
  id: string;
  name: string;
  mandirName: string;
  mandirCode: string;
  area: string;
  status: "open" | "closed";
  created: number;
}
export const gatewayUrl =
  process.env.NEXT_PUBLIC_RECEIPT_API_URL ||
  "https://satsang-receipt-api.satsang-sumitroy.workers.dev";
export const turnstileSitekey =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "0x4AAAAAAGnUQ6pgW4TmQKFZ";
const sessionKey = "satsang-staff-session";
let selected: CollectionRegister | null = null;
let registerCache = {
  cursor: null as string | null,
  rows: new Map<number, ReceiptWithItems>(),
};
export function currentCollection() {
  return selected;
}
export function selectCollection(collection: CollectionRegister | null) {
  selected = collection;
  registerCache = { cursor: null, rows: new Map() };
}
export function collectionPath(id: string, path: string) {
  return "/collections/" + encodeURIComponent(id) + path;
}
export function gatewaySignedIn() {
  return (
    typeof window !== "undefined" && Boolean(sessionStorage.getItem(sessionKey))
  );
}
export function gatewaySignOut() {
  const token = sessionStorage.getItem(sessionKey);
  sessionStorage.removeItem(sessionKey);
  selectCollection(null);
  window.dispatchEvent(new Event("cloud-session"));
  if (token)
    fetch(gatewayUrl + "/logout", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(10000),
    }).catch(() => {});
}
export async function gatewayRequest<T>(
  path: string,
  body?: unknown,
): Promise<T> {
  if (/^\/(config|receipts)(\/|\?|$)/.test(path)) {
    if (!selected) throw new Error("Open a collection register first.");
    path = collectionPath(selected.id, path);
  }
  const token = sessionStorage.getItem(sessionKey);
  const response = await fetch(gatewayUrl + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== "/login" && path !== "/register")
      gatewaySignOut();
    throw new Error(data.error || "Shared register is unavailable");
  }
  return data;
}
export async function gatewaySignIn(
  password: string,
  turnstileToken: string,
  email = "",
) {
  const result = await gatewayRequest<{ token: string }>("/login", {
    password,
    turnstileToken,
    email,
  });
  sessionStorage.setItem(sessionKey, result.token);
  selectCollection(null);
  window.dispatchEvent(new Event("cloud-session"));
}
export async function gatewayReceipts() {
  if (!selected) throw new Error("Open a collection register first.");
  const cache = registerCache;
  const path = collectionPath(
    selected.id,
    "/receipts" +
      (cache.cursor ? "?since=" + encodeURIComponent(cache.cursor) : ""),
  );
  const result = await gatewayRequest<{
    rows: ReceiptWithItems[];
    cursor: string | null;
  }>(path);
  for (const row of result.rows) cache.rows.set(row.receipt.id, row);
  cache.cursor = result.cursor;
  return [...cache.rows.values()].sort((a, b) => b.receipt.id - a.receipt.id);
}
