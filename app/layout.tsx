import type { Metadata, Viewport } from "next";
import { FONT_VARIABLES } from "./receiptFonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "मंदिर रसीद — Mandir Receipt",
  description: "The shared donation receipt register for Satsang Sri Mandir.",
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
  themeColor: "#20584b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hi" className={FONT_VARIABLES}>
      <body>{children}</body>
    </html>
  );
}
