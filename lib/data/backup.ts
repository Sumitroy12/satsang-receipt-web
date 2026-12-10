"use client";
// Backup = one JSON file the user downloads and keeps (Drive, computer, email to self). Restore
// reads that file back. There is no server copy anywhere — losing this file loses the data.
import { downloadFile } from "../share/sharing";
import { BackupData, exportAll, importAll } from "./db";
import { currentCollection } from "./gateway";

export async function downloadBackup(): Promise<void> {
  const collection = currentCollection();
  const data = await exportAll();
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const today = new Date().toISOString().slice(0, 10);
  downloadFile(
    blob,
    `${collection?.mandirCode || "SR"}-${collection?.id.slice(0, 8) || "main"}-receipt-backup-${today}.json`,
  );
}

/** Reads and validates a backup file, without changing anything yet. Throws if it is not valid. */
export async function readBackupFile(file: File): Promise<BackupData> {
  const text = await file.text();
  const data = JSON.parse(text) as Partial<BackupData>;
  if (
    !data ||
    typeof data !== "object" ||
    !Array.isArray(data.receipts) ||
    !Array.isArray(data.heads)
  ) {
    throw new Error("not a valid backup file");
  }
  return data as BackupData;
}

/** Replaces ALL local data with the backup. */
export async function restoreBackup(data: BackupData): Promise<void> {
  await importAll(data);
}
