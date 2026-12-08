"use client";
import { useStore } from "../store";

export default function SimpleHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const { canGoBack, back } = useStore();
  const handleBack = onBack ?? (canGoBack ? back : undefined);
  return (
    <div className="simple-header">
      {handleBack && (
        <button className="back-btn" onClick={handleBack} aria-label="Back">
          ←
        </button>
      )}
      <h1>{title}</h1>
    </div>
  );
}
