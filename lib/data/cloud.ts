"use client";
import { openDB } from "idb";
import type { ReceiptWithItems } from "./types";
import {
  gatewaySignedIn,
  gatewaySignIn,
  gatewaySignOut,
  gatewayRequest,
  gatewayReceipts,
} from "./gateway";
import { currentCollection, collectionPath } from "./gateway";
export const cloudEnabled = true;
export const hasCloudSession = gatewaySignedIn;
export const cloudSignOut = gatewaySignOut;
export const cloudSignIn = gatewaySignIn;
export function watchCloudSession(update: () => void) {
  update();
  window.addEventListener("cloud-session", update);
  return () => window.removeEventListener("cloud-session", update);
}
/** Administrators only: hides a receipt from staff (or shows it again). The server refuses other users. */
export async function cloudSetReceiptDeleted(id: number, deleted: boolean): Promise<void> {
  await gatewayRequest("/receipts/" + id + (deleted ? "/delete" : "/restore"), {});
}
export async function cloudGetReceipt(
  id: number,
): Promise<ReceiptWithItems | undefined> {
  return (
    (await gatewayRequest<ReceiptWithItems | null>("/receipts/" + id)) ??
    undefined
  );
}
export async function cloudRequest<T>(path: string): Promise<T> {
  if (path === "/status") {
    const result = await gatewayRequest<{ ready: boolean }>(path);
    return { driveConnected: result.ready } as T;
  }
  if (path === "/receipts") return (await gatewayReceipts()) as T;
  throw new Error("Unknown register operation");
}
interface Operation {
  requestId: string;
  collectionId?: string;
  edit: boolean;
  row: ReceiptWithItems;
  createdAt: number;
  saved?: ReceiptWithItems;
}
const outbox = () =>
  openDB("satsang-firestore-outbox", 1, {
    upgrade(db) {
      db.createObjectStore("operations", { keyPath: "requestId" });
    },
  });
export async function pendingCloudSaves(): Promise<Operation[]> {
  return ((await (await outbox()).getAll("operations")) as Operation[]).filter(
    (op) => !op.saved,
  );
}
export async function cloudSave(
  row: ReceiptWithItems,
  edit: boolean,
  requestId: string,
): Promise<ReceiptWithItems> {
  const collectionId = row.receipt.collectionId || currentCollection()?.id;
  if (!collectionId) throw new Error("Open a collection register first.");
  const local = await outbox();
  let operation: Operation | undefined = await local.get(
    "operations",
    requestId,
  );
  if (operation && (operation.collectionId || "main") !== collectionId)
    throw new Error("This save belongs to another register.");
  if (operation?.saved) return operation.saved;
  if (!operation) {
    operation = { requestId, collectionId, edit, row, createdAt: Date.now() };
    await local.put("operations", operation);
    window.dispatchEvent(new Event("cloud-outbox"));
  }
  const savedOperation = operation;
  const response = await gatewayRequest<{
    state: string;
    data: ReceiptWithItems;
  }>(
    collectionPath(savedOperation.collectionId || "main", "/receipts"),
    savedOperation,
  );
  const result = response.data;
  if (!result) throw new Error("Shared register did not confirm the save.");
  await local.put("operations", { ...savedOperation, saved: result });
  window.dispatchEvent(new Event("cloud-outbox"));
  return result;
}
/** Drops a pending save that will never go through. The receipt is not kept anywhere else. */
export async function discardCloudSave(requestId: string): Promise<void> {
  await (await outbox()).delete("operations", requestId);
  window.dispatchEvent(new Event("cloud-outbox"));
}
export async function retryCloudSave(requestId: string) {
  const operation: Operation | undefined = await (
    await outbox()
  ).get("operations", requestId);
  if (!operation) throw new Error("Pending save not found");
  return cloudSave(
    {
      ...operation.row,
      receipt: {
        ...operation.row.receipt,
        collectionId: operation.collectionId || "main",
      },
    },
    operation.edit,
    requestId,
  );
}
