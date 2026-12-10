---
name: Satsang receipt register
description: A calm shared workspace for mandir staff.
colors:
  primary: "#861622"
  primary-deep: "#64101c"
  background: "#fcf5e8"
  surface: "#ffffff"
  surface-alt: "#f5e8d5"
  ink: "#4a2423"
  muted: "#79625a"
  line: "#e8d7c0"
  pending: "#875519"
  cancelled: "#b34038"
typography:
  body:
    fontFamily: "Segoe UI, system-ui, Noto Sans Devanagari, Noto Sans Bengali, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  heading:
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.025em"
rounded:
  sm: "9px"
  md: "14px"
  lg: "20px"
spacing:
  control: "12px"
  group: "20px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "12px 20px"
    height: "46px"
---
# Design system: Satsang

## Overview
The register is a working surface for temple staff. Sindoor maroon actions, warm cream
paper surfaces and readable donor details take priority. Login uses a serif brand
voice; forms, data and navigation use a compact sans serif system.

## Colors
Sindoor maroon identifies primary actions and selected navigation. Warm genda tones separate the
daily summary and donation total. Amber means pending delivery; red identifies
cancelled receipts, errors or access removal. Color always accompanies text.

## Typography
Use the platform sans stack for controls and the existing self-hosted script fonts
for Hindi/Bengali fallback. Existing Noto Serif is reserved for brand and login
headline. Amounts use tabular figures. Desktop headings are 28–30px; mobile 24–25px.

## Layout
The desktop workspace is at most 1180px with 32px side padding, horizontal navigation
and a receipt list beside a 290px collection summary. Entry uses a main donor/payment
column with a 340px donation summary. Below 760px, navigation fixes to the bottom,
columns stack and side padding becomes 20px. No horizontal overflow at 390px.

## Elevation & Depth
Workspace panels use a single light border. Login and overlays use soft tinted
shadows. Avoid adding shadows to every panel.

## Shapes
Panels have 14px corners; inputs and buttons 8–9px. Language/payment choices are
compact rectangular segmented controls. All primary mobile actions are at least
48px high. Focus uses a visible warm outline.

## Components
Use shared buttons, fields, status dots, navigation and empty states. All list rows
are keyboard-operable buttons. Receipt entry uses labelled donor, payment and
amount sections. Password visibility is explicit. Registration explains approval
before submission. Staff access appears for administrators; only the owner sees
controls for granting and removing admin roles. File selectors use the maroon
action style, with the signature preview and supported image limits beside them.

PWA identity is English: Satsang Receipts. The app icon is a cream mandir and
receipt emblem on maroon; its maskable version includes additional safe padding.

## Do's and Don'ts
Use the mandir photo consistently on sign-in, home and receipts. Use real stored data,
not illustrative metrics. Keep loading, pending, error and empty states legible.
Respect reduced motion and browser zoom. Preserve each supported language.

The owner requested a Satsang/Sri Mandir identity instead of the previous corporate green. Use the existing greeting, serif mandir name and a real Deoghar Satsang Ashram image. An uploaded mandir photo replaces the default on sign-in, home and receipts. Image credits remain visible for the licensed default. English is the default; Hindi and Bengali remain secondary options.
