import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { default: "Aristotle House", template: "%s · Aristotle House" },
  description: "Aristotle House operating platform",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#0B0A0F", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
