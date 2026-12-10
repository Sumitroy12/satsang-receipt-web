# Shared receipt register

The static Next.js frontend is hosted on GitHub Pages. It calls the Cloudflare
Worker at `https://satsang-receipt-api.satsang-sumitroy.workers.dev`.
Firestore Standard in the existing `khushici` project stores receipts, immutable
save operations and central financial-year counters. Shared temple configuration
is persisted in the Cloudflare Durable Object SQLite store.
The provisioned database location is `nam5`. Firebase remains on the free Spark plan.

## Access and saves

- Staff use one shared application password. It is different from the private
  Firebase backend password. The frontend never receives a Firebase ID token.
- Turnstile is verified by the Worker before staff sign-in. Sessions expire after
  eight hours. The gateway limits login attempts, reads, and writes.
- Firebase rules permit only the dedicated backend UID. Receipt creation, counter
  advancement, and an immutable operation must commit together.
- The browser stores a save operation before sending it. Retrying uses the same
  operation ID, including after a timeout. Preview numbers are provisional.
- Edits require the receipt's current revision. Financial-year and numbering
  fields cannot be changed. Cancellation keeps the original receipt and number.
- The initial receipt load reads the register; subsequent refreshes read changes
  using the Firestore server timestamp cursor. IndexedDB receipts from the old
  application are not uploaded automatically.
- Local backup restore does not overwrite the shared register. Existing receipts
  require a separately reviewed migration to resolve duplicate numbers.

## Deployment and secrets

Pushes to `main` build the static export and deploy `out` through the existing
GitHub Pages workflow. Hosting is not moved to Firebase or Cloudflare.

The Worker secrets are `SHARED_PASSWORD`, `FIREBASE_PASSWORD`, and
`TURNSTILE_SECRET_KEY`. Store them in Cloudflare, never in the public repository.
The generated staff login is also in the git-ignored `.env.staff.private.json` on
the owner's laptop. `.env.firebase-server.private.json` is backend-only.

The only active Worker configuration is `cloudflare/firebase-worker/wrangler.toml`.
Earlier Drive/Supabase scaffolds are not used by this application.

## Verification

The Worker integration test uses the Firestore emulator and the actual rules file.
It checks concurrent numbering, idempotent retry, stale edits, denied anonymous
and unrelated-user access, and denied counter-only writes. Production tests should
not create disposable donation receipts in the real register.

Free quotas still apply. Rate limits and bot verification reduce abuse but cannot
guarantee availability under every DDoS attack. Free Firestore managed backups are
not enabled; staff can export the application backup from its existing UI.
