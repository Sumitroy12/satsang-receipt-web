import type { Metadata, Viewport } from "next";
import { FONT_VARIABLES } from "./receiptFonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "मंदिर रसीद — Mandir Receipt",
  description: "Donation receipts for Satsang Sri Mandir. Works offline, nothing leaves your device.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#7A1030",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi" className={FONT_VARIABLES}>
      <body>{children}</body>
    </html>
  );
}
