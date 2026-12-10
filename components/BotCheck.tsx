"use client";
import { useEffect, useRef } from "react";
import { turnstileSitekey } from "../lib/data/gateway";
interface Turnstile { render(target: HTMLElement, options: Record<string, unknown>): string; remove(id: string): void }
declare global { interface Window { turnstile?: Turnstile } }
export default function BotCheck({ onToken, reset }: { onToken: (token: string) => void; reset: number }) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | undefined;
    const render = () => { if (target.current && window.turnstile && !id) id = window.turnstile.render(target.current, { sitekey: turnstileSitekey, action: "staff_login", callback: onToken, "expired-callback": () => onToken(""), "error-callback": () => onToken("") }); };
    let script = document.querySelector<HTMLScriptElement>("script[data-staff-turnstile]");
    if (!script) { script = document.createElement("script"); script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; script.async = true; script.dataset.staffTurnstile = "true"; document.head.append(script); }
    script.addEventListener("load", render); render();
    return () => { script?.removeEventListener("load", render); if (id && window.turnstile) window.turnstile.remove(id); };
  }, [onToken, reset]);
  return <div ref={target} aria-label="Staff login verification" />;
}
