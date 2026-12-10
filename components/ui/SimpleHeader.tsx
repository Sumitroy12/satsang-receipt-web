"use client";
import { useStore } from "../store";
import Icon from "./Icon";

export default function SimpleHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const { canGoBack, back } = useStore();
  const handleBack = onBack ?? (canGoBack ? back : undefined);
  return (
    <header className="simple-header">
      {handleBack && (
        <button className="back-btn" onClick={handleBack} aria-label="Back">
          <Icon name="back" size={20} />
        </button>
      )}
      <h1>{title}</h1>
    </header>
  );
}
