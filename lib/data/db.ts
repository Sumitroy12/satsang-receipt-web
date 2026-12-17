"use client";
// Shared gateway storage, with IndexedDB retained for legacy local data.
// One receipt row holds its items embedded (unlike the Android app's two SQL tables),
// which is simpler for a document-style store and does not change what a backup contains.
import { openDB, IDBPDatabase, DBSchema } from "idb";
import { Text3 } from "../core/lang";
import {
  Settings,
  defaultSettings,
  Head,
  FieldDef,
  Receipt,
  ReceiptWithItems,
  withTemplateFields,
} from "./types";
import { cleanDesigns, cleanPage } from "../ui/layout";
import {
  cloudEnabled,
  cloudGetReceipt,
  cloudRequest,
  cloudSave,
} from "./cloud";
import { gatewayRequest } from "./gateway";
import {
  currentCollection,
  CollectionRegister,
  collectionPath,
} from "./gateway";

interface Schema extends DBSchema {
  kv: { key: string; value: unknown };
  heads: { key: number; value: Head };
  fields: { key: number; value: FieldDef };
  receipts: {
    key: number;
    value: ReceiptWithItems;
    indexes: { fy: string; phone: string };
  };
}

const DB_NAME = "mandir-receipt";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function getDb(): Promise<IDBPDatabase<Schema>> {
  if (!dbPromise) {
    dbPromise = openDB<Schema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore("kv");
        db.createObjectStore("heads", { keyPath: "id", autoIncrement: true });
        db.createObjectStore("fields", { keyPath: "id", autoIncrement: true });
        const receipts = db.createObjectStore("receipts", {
          keyPath: "receipt.id",
          autoIncrement: false,
        });
        receipts.createIndex("fy", "receipt.fy");
        receipts.createIndex("phone", "receipt.phone");
      },
    });
  }
  return dbPromise;
}

// ---- Settings (one row) ----

function settingsFromJson(o: Record<string, unknown> | null): Settings {
  const d = defaultSettings();
  if (!o) return d;
  const text = (key: string, fallback: Text3): Text3 =>
    o[key] && typeof o[key] === "object" ? Text3.fromJSON(o[key]) : fallback;
  return {
    setupDone: Boolean(o.setupDone),
    collectionId:
      typeof o.collectionId === "string"
        ? o.collectionId
        : currentCollection()?.id || "",
    collectionArea:
      typeof o.collectionArea === "string" ? o.collectionArea : "",
    collectionName:
      typeof o.collectionName === "string"
        ? o.collectionName
        : "Arghya collection",
    mandirCode: typeof o.mandirCode === "string" ? o.mandirCode : "SR",
    mandirName: text("mandirName", d.mandirName),
    greeting: text("greeting", d.greeting),
    address: text("address", d.address),
    footer: text("footer", d.footer),
    prefix: typeof o.prefix === "string" ? o.prefix : d.prefix,
    floorFy: typeof o.floorFy === "string" ? o.floorFy : "",
    floor: typeof o.floor === "number" ? o.floor : 1,
    message: text("message", d.message),
    // Settings saved before designs existed get the template's photo-less header.
    showPhoto: o.designs !== undefined && Boolean(o.showPhoto),
    showWords: o.showWords !== undefined ? Boolean(o.showWords) : true,
    showAddress: o.showAddress !== undefined ? Boolean(o.showAddress) : true,
    showSignature:
      o.showSignature !== undefined ? Boolean(o.showSignature) : true,
    page: cleanPage(o.page, o.paperA6),
    uiLang:
      o.languagePreferenceVersion === 1 &&
      (o.uiLang === "hi" || o.uiLang === "bn")
        ? o.uiLang
        : "en",
    languagePreferenceVersion: 1,
    templePhotoDataUrl:
      typeof o.templePhotoDataUrl === "string" ? o.templePhotoDataUrl : "",
    lastBackupAt: typeof o.lastBackupAt === "number" ? o.lastBackupAt : 0,
    logoDataUrl: typeof o.logoDataUrl === "string" ? o.logoDataUrl : "",
    signatureDataUrl:
      typeof o.signatureDataUrl === "string" ? o.signatureDataUrl : "",
    devPinHash: typeof o.devPinHash === "string" ? o.devPinHash : "",
    designs: cleanDesigns(o.designs),
    extraPhotos: [0, 1].map((i) => {
      const p = Array.isArray(o.extraPhotos) ? o.extraPhotos[i] : "";
      return typeof p === "string" && p.startsWith("data:image/") ? p : "";
    }),
    showInvocation: Boolean(o.showInvocation),
  };
}

export async function loadSettings(): Promise<Settings> {
  if (cloudEnabled)
    return settingsFromJson(
      await gatewayRequest<Record<string, unknown> | null>("/config/settings"),
    );
  const db = await getDb();
  const raw = await db.get("kv", "settings");
  return settingsFromJson((raw as Record<string, unknown>) ?? null);
}

export async function saveSettings(s: Settings): Promise<void> {
  if (cloudEnabled) {
    await gatewayRequest(
      s.collectionId ? collectionPath(s.collectionId, "/config") : "/config",
      { kind: "settings", value: s },
    );
    return;
  }
  const db = await getDb();
  await db.put("kv", JSON.parse(JSON.stringify(s)), "settings");
}

// ---- Heads ----

export async function listHeads(): Promise<Head[]> {
  if (cloudEnabled) return gatewayRequest<Head[]>("/config/heads");
  const db = await getDb();
  const all = await db.getAll("heads");
  return all.sort((a, b) => a.sort - b.sort || a.id - b.id);
}

export async function saveHead(h: Head): Promise<number> {
  if (cloudEnabled)
    return (
      await gatewayRequest<{ id: number }>("/config", {
        kind: "head",
        value: h,
      })
    ).id;
  const db = await getDb();
  return (await db.put("heads", h)) as number;
}

export async function deleteHeadRow(id: number): Promise<void> {
  if (cloudEnabled) {
    await gatewayRequest("/config", { kind: "deleteHead", id });
    return;
  }
  const db = await getDb();
  await db.delete("heads", id);
}

// ---- Fields ----

export async function listFields(): Promise<FieldDef[]> {
  if (cloudEnabled)
    return withTemplateFields(await gatewayRequest<FieldDef[]>("/config/fields"));
  const db = await getDb();
  return withTemplateFields(await db.getAll("fields"));
}

export async function saveField(f: FieldDef): Promise<number> {
  if (cloudEnabled)
    return (
      await gatewayRequest<{ id: number }>("/config", {
        kind: "field",
        value: f,
      })
    ).id;
  const db = await getDb();
  return (await db.put("fields", f)) as number;
}

export async function deleteFieldRow(id: number): Promise<void> {
  if (cloudEnabled) {
    await gatewayRequest("/config", { kind: "deleteField", id });
    return;
  }
  const db = await getDb();
  await db.delete("fields", id);
}

// ---- Receipts ----

export async function listReceipts(): Promise<ReceiptWithItems[]> {
  if (cloudEnabled) return cloudRequest<ReceiptWithItems[]>("/receipts");
  const db = await getDb();
  const all = await db.getAll("receipts");
  return all.sort((a, b) => b.receipt.id - a.receipt.id);
}

export async function getReceipt(
  id: number,
): Promise<ReceiptWithItems | undefined> {
  if (cloudEnabled) return cloudGetReceipt(id);
  const db = await getDb();
  return db.get("receipts", id);
}

export async function putReceipt(row: ReceiptWithItems): Promise<void> {
  if (cloudEnabled) {
    await cloudSave(row, true, crypto.randomUUID());
    return;
  }
  const db = await getDb();
  await db.put("receipts", row);
}

export async function maxSeqForFy(fy: string): Promise<number | null> {
  const db = await getDb();
  const all = await db.getAllFromIndex("receipts", "fy", fy);
  if (all.length === 0) return null;
  return Math.max(...all.map((r) => r.receipt.seq));
}

/** Gives a never-used primary key for a new receipt (IndexedDB autoIncrement does not work with a nested keyPath). */
export async function nextReceiptId(): Promise<number> {
  const db = await getDb();
  const all = await db.getAllKeys("receipts");
  return all.length === 0 ? 1 : Math.max(...(all as number[])) + 1;
}

// ---- Full-data export/import (backup) ----

export interface BackupData {
  collection?: CollectionRegister;
  version: number;
  settings: Settings;
  heads: Head[];
  fields: FieldDef[];
  receipts: ReceiptWithItems[];
}

export async function exportAll(): Promise<BackupData> {
  if (cloudEnabled) {
    const collection = currentCollection();
    const [settings, heads, fields, receipts] = await Promise.all([
      loadSettings(),
      listHeads(),
      listFields(),
      listReceipts(),
    ]);
    return {
      version: 1,
      settings,
      heads,
      fields,
      receipts,
      collection: collection || undefined,
    };
  }
  const db = await getDb();
  const [settings, heads, fields, receipts] = await Promise.all([
    loadSettings(),
    db.getAll("heads"),
    db.getAll("fields"),
    db.getAll("receipts"),
  ]);
  return { version: 1, settings, heads, fields, receipts };
}

/** Replaces ALL local data with the backup. Used by Restore. */
export async function importAll(data: BackupData): Promise<void> {
  if (cloudEnabled)
    throw new Error(
      "Restoring local backups into the shared register requires a reviewed data migration.",
    );
  const db = await getDb();
  const tx = db.transaction(["kv", "heads", "fields", "receipts"], "readwrite");
  await Promise.all([
    tx.objectStore("kv").clear(),
    tx.objectStore("heads").clear(),
    tx.objectStore("fields").clear(),
    tx.objectStore("receipts").clear(),
  ]);
  const settings = settingsFromJson(
    data.settings as unknown as Record<string, unknown>,
  );
  await tx
    .objectStore("kv")
    .put(JSON.parse(JSON.stringify(settings)), "settings");
  for (const h of data.heads ?? []) await tx.objectStore("heads").put(h);
  for (const f of data.fields ?? []) await tx.objectStore("fields").put(f);
  for (const r of data.receipts ?? []) {
    const row: ReceiptWithItems = {
      receipt: {
        ...r.receipt,
        lang:
          r.receipt.lang === "bn" || r.receipt.lang === "en"
            ? r.receipt.lang
            : "hi",
      },
      items: r.items,
    };
    await tx.objectStore("receipts").put(row);
  }
  await tx.done;
}

/**
 * First-run defaults: the standard three donation heads. One readwrite transaction, so two
 * concurrent calls (e.g. React calling an effect twice) can't both see "empty" and double-insert.
 */
export async function ensureSeedData(): Promise<void> {
  if (cloudEnabled) return;
  const db = await getDb();
  const tx = db.transaction("heads", "readwrite");
  const store = tx.objectStore("heads");
  if ((await store.count()) === 0) {
    const seed: Omit<Head, "id">[] = [
      {
        nameHi: "प्रणामी",
        nameBn: "প্রণামী",
        nameEn: "Pranami",
        sort: 0,
        active: true,
        quickAmounts: "",
      },
      {
        nameHi: "दक्षिणा",
        nameBn: "দক্ষিণা",
        nameEn: "Dakshina",
        sort: 1,
        active: true,
        quickAmounts: "",
      },
      {
        nameHi: "आनंद बाज़ार",
        nameBn: "আনন্দ বাজার",
        nameEn: "Ananda Bazar",
        sort: 2,
        active: true,
        quickAmounts: "",
      },
    ];
    for (const h of seed) await store.add(h as Head);
  }
  await tx.done;
}
