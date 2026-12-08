"use client";
import { useEffect } from "react";
import { useStore } from "../store";

export default function Toast() {
  const { message, setMessage, settings } = useStore();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 3000);
    return () => clearTimeout(t);
  }, [message, setMessage]);
  if (!message) return null;
  return (
    <div className="toast" onClick={() => setMessage(null)}>
      {message.get(settings.uiLang)}
    </div>
  );
}
