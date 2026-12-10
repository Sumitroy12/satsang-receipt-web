# Shared receipt register

The static Next.js frontend is hosted on GitHub Pages. It calls the Cloudflare
Worker at `https://satsang-receipt-api.satsang-sumitroy.workers.dev`.
Firestore Standard in the existing `khushici` project stores receipts, immutable
save operations and central financial-year counters. Shared temple configuration
is persisted in the Cloudflare Durable Object SQLite store.
The provisioned database location is `nam5`. Firebase remains on the free Spark plan.

## Access and saves

- Staff register with a name, email and individual password. Accounts start pending
  and cannot access register data until the owner approves them under **Staff access**.
  The owner signs in using `rsumit1996@gmail.com` and the existing app password.
  This is different from the private Firebase backend password. The frontend never
  receives a Firebase ID token.
- Staff accounts and salted PBKDF2 password hashes are held in Durable Object
  SQLite. Disabled accounts lose all sessions immediately. Only the owner can
  list, approve, decline or disable staff accounts. Sign-out revokes its session.
- Turnstile is verified by the Worker before registration or sign-in. Sessions expire after
  eight hours. The gateway limits login attempts, reads, and writes.
- Firebase rules permit only the dedicated backend UID. Receipt creation, counter
  advancement, and an immutable operation must commit together.
- The Durable Object queues receipt commits to avoid competing numbering writes;
  Firestore transactions remain the final atomicity check.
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
The owner app credential is also in the git-ignored `.env.staff.private.json` on
the owner's laptop. `.env.firebase-server.private.json` is backend-only.

The only active Worker configuration is `cloudflare/firebase-worker/wrangler.toml`.
Earlier Drive/Supabase scaffolds are not used by this application.

## Verification

The Worker integration test uses the Firestore emulator and the actual rules file.
It checks concurrent numbering, idempotent retry, stale edits, denied anonymous
and unrelated-user access, denied counter-only writes, pending-account denial,
administrator-only approvals, hashed passwords and session revocation. Production tests should
not create disposable donation receipts in the real register.

Free quotas still apply. Rate limits and bot verification reduce abuse but cannot
guarantee availability under every DDoS attack. Free Firestore managed backups are
not enabled; staff can export the application backup from its existing UI.

## Mandir branding and languages

English is the default for old unversioned settings and new installs. An explicit later Hindi/Bengali choice is retained. Shared `templePhotoDataUrl` stores a compressed uploaded photo. The bounded, rate-limited public `/branding` endpoint returns only that photo for sign-in; it excludes all other settings. Home and receipts share the image, falling back to the licensed Deoghar photo. Its attribution is in `public/assets/CREDITS.md`, the UI and generated PDFs.

Optional Hindi and Bengali translation packs are downloaded independently to each browser. Both use pinned Apache-2.0 Udgam Labs Paar models (~29 MB model files each, plus the shared runtime), cached by Transformers.js. Downloads never consume the application's Firestore quota. Previously enabled packs reopen from browser cache when needed. If translation fails or no pack was requested, English remains visible. Names and reference numbers are never machine-translated.
