# Satsang receipt register

## Product
A shared donation receipt register for Satsang Sri Mandir. Temple staff create,
find, edit, cancel, print and share donation receipts. Hindi, Bengali and English
are supported. Phone use and occasional usage are primary requirements.

## Platform and stack
Web PWA built with Next.js static export and React. GitHub Pages hosts the UI.
A Cloudflare Worker and SQLite Durable Object gate requests, accounts, sessions
and shared configuration. Firebase Firestore stores receipts and central numbers.
The owner requires free plans. Shubh Shagun must not be modified.

## Access
The owner requested staff self-registration with individual passwords and explicit
administrator approval. Pending and disabled accounts cannot access register data.
The existing owner app password remains the administrator credential, used with
rsumit1996@gmail.com. This differs from the private Firebase backend credential.

## Workflows
Sign in or register, await approval, create a donation, preview its PDF, save to
receive a central number, then share or print. Existing device-local receipts are
not automatically migrated. Retries reuse operation IDs and edits check revisions.

## Design scope
The owner requested a complete modern UI redesign, preserving receipt behavior
and GitHub Pages hosting. The printed receipt layout stays familiar; its photo uses the uploaded mandir image or the Deoghar default.

## Collection registers
All approved staff can collect for any Sri Mandir. Login opens a dashboard of
ongoing and closed registers. The common administrator configures each register's
mandir name, existing central code, collection title and area once. Staff open a
register and create receipts within that selection. Receipt lists, reports,
configuration and exports are register-scoped. Each mandir code has its own
financial-year numbering; multiple areas/registers sharing a code share its series.
The legacy SR register and existing receipt numbers remain available.
