import type { Metadata, Viewport } from "next";
import { FONT_VARIABLES } from "./receiptFonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "मंदिर रसीद — Mandir Receipt",
  description: "Donation receipts for Satsang Sri Mandir. Works offline, nothing leaves your device.",
  manifest: "manifest.json",
  icons: {
    icon: ["icons/icon-192.png", "icons/icon-512.png"],
    apple: "icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "मंदिर रसीद",
    statusBarStyle: "black-translucent",
  },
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
