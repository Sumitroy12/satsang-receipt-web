# Mandir Receipt (web)

Shared donation receipt register for Satsang Sri Mandir in Hindi, Bengali and
English. Staff register with individual credentials and receive administrator
approval before accessing receipts.

Live: https://sumitroy12.github.io/satsang-receipt-web/

## Stack

- Next.js static export and React on GitHub Pages.
- Cloudflare Worker and SQLite Durable Object for accounts, sessions, request
  limits and shared temple configuration.
- Firebase Firestore for receipts, immutable save operations and atomic numbering.
- IndexedDB for pending save operations and legacy local data.
- Canvas and jsPDF for the existing receipt PDF; Web Share and download for sharing.
- Self-hosted Hindi/Bengali/serif fonts and optional English-to-Hindi translation.

## Develop

Run `npm install`, then `npm run dev`. Open
`http://localhost:3000/satsang-receipt-web/` (the GitHub Pages base path also applies
in development). Production builds use `npm run build`.

## Deploy

Push to `main` to build and publish the frontend through the GitHub Pages workflow.
Deploy Worker changes separately from `cloudflare/firebase-worker`. Keep all secret
credentials out of the repository. See [backend setup](docs/SHARED_REGISTER.md).

## Interface

[DESIGN.md](DESIGN.md) records UI colors, typography and responsive patterns.
[PRODUCT.md](PRODUCT.md) records roles, workflows and deployment constraints.
Receipts retain their layout and use the shared mandir photo, with Deoghar as the default.

## Limits

Receipt saves require a connection. Existing local receipts are not automatically
migrated, and local restore cannot overwrite the shared register. Free service
quotas apply. PDF output is a raster page embedded in a PDF. Optional translation
supports separate optional English-to-Hindi and English-to-Bengali packs (~29 MB each). Names and reference numbers stay as entered; check generated translations before saving.

## Collection workspace
Login opens the collection dashboard. Administrators use New collection register
to enter the mandir's existing central code, name, register title and area. Staff
open a register once, then create receipts in it. All registers switches context.
Closed registers retain their history. Each code (such as SVNCP or SCPNE) has a
separate financial-year series. Reports and backups export the selected register.
