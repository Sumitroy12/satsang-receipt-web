"use client";
// Holds app state and loads/saves to IndexedDB. Screens read this context and call its functions;
// they never touch lib/data directly. Mirrors the role of the Android app's AppViewModel.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Text3 } from "../lib/core/lang";
import {
  ensureSeedData,
  listFields,
  listHeads,
  listReceipts,
  loadSettings,
  saveSettings as dbSaveSettings,
} from "../lib/data/db";
import {
  FieldDef,
  Head,
  NewReceiptInput,
  ReceiptWithItems,
  Settings,
  defaultSettings,
} from "../lib/data/types";
import { Draft, draftFromReceipt, emptyDraft } from "../lib/ui/draft";
import { currentCollection } from "../lib/data/gateway";

export type Screen =
  | { kind: "home" }
  | { kind: "newReceipt" }
  | { kind: "preview" }
  | { kind: "sent"; id: number }
  | { kind: "receipts" }
  | { kind: "detail"; id: number }
  | { kind: "report" }
  | { kind: "settingsHome" }
  | { kind: "heads" }
  | { kind: "fields" }
  | { kind: "design" };

interface StoreValue {
  ready: boolean;
  settings: Settings;
  heads: Head[];
  fields: FieldDef[];
  receipts: ReceiptWithItems[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  message: Text3 | null;
  setMessage: (m: Text3 | null) => void;
  updateSettings: (change: (s: Settings) => Settings) => Promise<void>;
  refreshHeads: () => Promise<void>;
  refreshFields: () => Promise<void>;
  refreshReceipts: () => Promise<void>;
  refreshAll: () => Promise<void>;

  // navigation
  screen: Screen;
  canGoBack: boolean;
  go: (s: Screen) => void;
  back: () => void;
  tab: (s: Screen) => void;

  // new/edit receipt form
  draft: Draft;
  setDraft: (d: Draft | ((d: Draft) => Draft)) => void;
  startNew: () => void;
  editReceipt: (data: ReceiptWithItems) => void;
  copyFromReceipt: (data: ReceiptWithItems) => void;
  preview: PreviewState | null;
  setPreview: (p: PreviewState | null) => void;
}

export interface PreviewState {
  input: NewReceiptInput;
  data: ReceiptWithItems;
  previewPngUrl: string;
}

const StoreContext = createContext<StoreValue | null>(null);

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [settings, setSettings] = useState<Settings>(defaultSettings());
  const [heads, setHeads] = useState<Head[]>([]);
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [receipts, setReceipts] = useState<ReceiptWithItems[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Text3 | null>(null);
  const [stack, setStack] = useState<Screen[]>([{ kind: "home" }]);
  const [draft, setDraft] = useState<Draft>(emptyDraft("en"));
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const refreshHeads = useCallback(async () => setHeads(await listHeads()), []);
  const refreshFields = useCallback(
    async () => setFields(await listFields()),
    [],
  );
  const refreshReceipts = useCallback(
    async () => setReceipts(await listReceipts()),
    [],
  );

  const refreshAll = useCallback(async () => {
    await ensureSeedData();
    const [s, h, f, r] = await Promise.all([
      loadSettings(),
      listHeads(),
      listFields(),
      listReceipts(),
    ]);
    setSettings(s);
    document.documentElement.lang = s.uiLang;
    setHeads(h);
    setFields(f);
    setReceipts(r);
  }, []);

  useEffect(() => {
    refreshAll()
      .then(() => setReady(true))
      .catch((e) =>
        setLoadError(
          e instanceof Error
            ? e.message
            : "Unable to open the receipt register",
        ),
      );
  }, [refreshAll]);

  const updateSettings = useCallback(
    async (change: (s: Settings) => Settings) => {
      const next = change(settings);
      await dbSaveSettings(next);
      setSettings(next);
      document.documentElement.lang = next.uiLang;
    },
    [settings],
  );

  const go = useCallback((s: Screen) => setStack((st) => [...st, s]), []);
  const back = useCallback(
    () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)),
    [],
  );
  const tab = useCallback(
    (s: Screen) =>
      setStack(s.kind === "home" ? [{ kind: "home" }] : [{ kind: "home" }, s]),
    [],
  );

  const startNew = useCallback(() => {
    if (currentCollection()?.status === "closed") {
      setMessage(
        new Text3(
          "This collection is closed. Ask the administrator to reopen it.",
        ),
      );
      return;
    }
    setDraft(emptyDraft(settings.uiLang));
    go({ kind: "newReceipt" });
  }, [settings.uiLang, go]);

  const editReceipt = useCallback(
    (data: ReceiptWithItems) => {
      setDraft(draftFromReceipt(data, fields));
      go({ kind: "newReceipt" });
    },
    [fields, go],
  );

  const copyFromReceipt = useCallback(
    (data: ReceiptWithItems) => {
      const d = draftFromReceipt(data, fields);
      setDraft({
        ...d,
        editId: null,
        date: new Date(),
        refNo: "",
        note: "",
        original: [],
        kept: [],
      });
      go({ kind: "newReceipt" });
    },
    [fields, go],
  );

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      settings,
      heads,
      fields,
      receipts,
      busy,
      setBusy,
      message,
      setMessage,
      updateSettings,
      refreshHeads,
      refreshFields,
      refreshReceipts,
      refreshAll,
      screen: stack[stack.length - 1],
      canGoBack: stack.length > 1,
      go,
      back,
      tab,
      draft,
      setDraft,
      startNew,
      editReceipt,
      copyFromReceipt,
      preview,
      setPreview,
    }),
    [
      ready,
      settings,
      heads,
      fields,
      receipts,
      busy,
      message,
      updateSettings,
      refreshHeads,
      refreshFields,
      refreshReceipts,
      refreshAll,
      stack,
      go,
      back,
      tab,
      draft,
      startNew,
      editReceipt,
      copyFromReceipt,
      preview,
    ],
  );

  if (loadError)
    return (
      <main className="screen-body">
        <h1>Unable to open receipt register</h1>
        <p role="alert">{loadError}</p>
        <button
          className="btn"
          onClick={() => {
            setLoadError("");
            refreshAll()
              .then(() => setReady(true))
              .catch((e) => setLoadError(e.message));
          }}
        >
          Retry
        </button>
      </main>
    );
  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

/** Runs an action, showing [onError] if it throws. Mirrors AppViewModel.run(). */
export function useRunAction() {
  const { setBusy, setMessage, busy } = useStore();
  return useCallback(
    async (action: () => Promise<void>, onError: Text3) => {
      if (busy) return;
      setBusy(true);
      try {
        await action();
      } catch (e) {
        console.error(e);
        setMessage(onError);
      } finally {
        setBusy(false);
      }
    },
    [busy, setBusy, setMessage],
  );
}
