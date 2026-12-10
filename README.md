# Mandir Receipt (web)

Donation receipt app for Satsang Sri Mandir — Hindi / Bengali / English. A browser-only PWA:
no server, no account, no internet needed after the first visit. All data (receipts, settings,
heads, fields) lives in this browser's IndexedDB; backup/restore is a JSON file you keep yourself.

Live: https://sumitroy12.github.io/satsang-receipt-web/

## Stack

- Next.js static export (`output: "export"`) — no server code anywhere.
- IndexedDB (`idb`) for all data.
- Canvas → `jsPDF` for the receipt PDF, matching the Android app's vintage design.
- `next/font/local` for self-hosted Devanagari/Bengali/serif fonts (GitHub Pages–subpath safe).
- `@huggingface/transformers` for optional English→Hindi translation (downloads once, ~29 MB).
- Web Share API for sending the PDF to WhatsApp; falls back to download elsewhere.

## Develop

```bash
npm install
npm run dev
```

The app is served under `/satsang-receipt-web` even in dev (see `next.config.ts`), matching the
GitHub Pages project-page URL — open `http://localhost:3000/satsang-receipt-web/`.

## Deploy

Push to `main` — `.github/workflows/deploy.yml` builds and publishes to GitHub Pages automatically.
No manual steps.

## Known limits

- Translation covers English → Hindi only (no small enough Bengali model exists yet); Bengali
  fields print only what the user actually typed.
- The PDF page is a high-resolution raster image embedded in a one-page PDF, not vector text —
  a deliberate trade-off for a browser-only build (see `lib/pdf/buildReceiptPdf.ts`).
- The Restore action is gated by a PIN (`lib/ui/devPin.ts`) so only the app's maker can wipe a
  mandir's data by mistake; changeable from Settings. This is a UX speed bump, not real security —
  there's no server to enforce it against someone who opens devtools.
# Shared backend

The frontend stays on GitHub Pages. Receipt data, shared configuration, and central
numbering now use Firebase through a protected Cloudflare gateway. See
[shared register setup](docs/SHARED_REGISTER.md) for access, deployment, and checks.
