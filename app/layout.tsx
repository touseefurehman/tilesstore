import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "TileTrack – Tile store POS & inventory", description: "Sales, inventory & expense system on Next.js + Vercel + Neon", robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
