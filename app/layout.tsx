import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "TileTrack", description: "Sales, inventory and expenses", robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
