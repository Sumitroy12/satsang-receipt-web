import type { Metadata, Viewport } from "next";
import { FONT_VARIABLES } from "./receiptFonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Satsang Sri Mandir — Receipt Register",
  description: "The shared donation receipt register for Satsang Sri Mandir.",
  manifest: "manifest.json",
  icons: {
    icon: ["icons/icon-192.png?v=3", "icons/icon-512.png?v=3"],
    apple: "icons/apple-touch-icon.png?v=3",
  },
  appleWebApp: {
    capable: true,
    title: "Satsang Receipts",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#861622",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={FONT_VARIABLES}>
      <body>{children}</body>
    </html>
  );
}
