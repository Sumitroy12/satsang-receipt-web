"use client";
// Gates destructive actions (restore, future deletes) behind a PIN only the app's maker knows.
// This is a client-only app with no server, so this is a speed bump for other users of the app,
// not real security — anyone opening devtools could bypass it. Good enough for its purpose.
//
// The PIN itself is changeable from inside the app (Settings > change PIN), stored as its hash in
// Settings so it persists in this browser's data. DEFAULT_PIN_HASH is only the first-run value,
// before the maker has ever changed it.
export const DEFAULT_PIN_HASH = "0fb53a8e05789315484422a8aa740e072c8af2f97d31a97ac71f05428c20e6c9";

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function checkDevPin(pin: string, storedHash: string): Promise<boolean> {
  return (await sha256(pin.trim())) === (storedHash || DEFAULT_PIN_HASH);
}
