"use client";
import { useEffect } from "react";
import CloudGate from "./CloudGate";
import { StoreProvider, useStore } from "./store";
import BottomNav from "./ui/BottomNav";
import Toast from "./ui/Toast";
import Home from "./screens/Home";
import NewReceiptScreen from "./screens/NewReceipt";
import PreviewScreen from "./screens/Preview";
import SentScreen from "./screens/Sent";
import ReceiptsList from "./screens/ReceiptsList";
import ReceiptDetail from "./screens/ReceiptDetail";
import ReportScreen from "./screens/Report";
import SettingsHome from "./screens/SettingsHome";
import HeadsScreen from "./screens/Heads";
import FieldsScreen from "./screens/Fields";
import DesignScreen from "./screens/Design";
import LayoutEditor from "./screens/LayoutEditor";
import { useIsAdmin } from "./CloudGate";

function Router() {
  const { ready, settings, screen } = useStore();
  const isAdmin = useIsAdmin();
  if (!ready) {
    return (
      <div className="screen-body" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="spinner" style={{ borderTopColor: "var(--sindoor)", borderColor: "var(--line)" }} />
      </div>
    );
  }
  if (!settings.setupDone && isAdmin) {
    return <DesignScreen firstRun />;
  }
  // Everything that changes the shared setup is for administrators (the server enforces it too).
  if (!isAdmin && ["heads", "fields", "design", "layout"].includes(screen.kind))
    return <SettingsHome />;
  switch (screen.kind) {
    case "home":
      return <Home />;
    case "newReceipt":
      return <NewReceiptScreen />;
    case "preview":
      return <PreviewScreen />;
    case "sent":
      return <SentScreen id={screen.id} />;
    case "receipts":
      return <ReceiptsList />;
    case "detail":
      return <ReceiptDetail id={screen.id} />;
    case "report":
      return <ReportScreen />;
    case "settingsHome":
      return <SettingsHome />;
    case "heads":
      return <HeadsScreen />;
    case "fields":
      return <FieldsScreen />;
    case "design":
      return <DesignScreen />;
    case "layout":
      return <LayoutEditor />;
  }
}

function ShellBody() {
  const { settings, screen } = useStore();
  const showNav = settings.setupDone;
  return (
    <div id="app-root">
      <a className="skip-link" href="#workspace">Skip to content</a>
      {showNav && <BottomNav />}
      <main id="workspace" className={`workspace screen-${screen.kind}`} tabIndex={-1}><Router /></main>
      <Toast />
    </div>
  );
}

function useRegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch((e) => console.warn("sw register failed", e));
  }, []);
}

export default function AppShell() {
  useRegisterServiceWorker();
  return (
    <CloudGate><StoreProvider>
      <ShellBody />
    </StoreProvider></CloudGate>
  );
}
