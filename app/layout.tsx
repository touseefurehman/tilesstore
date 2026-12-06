import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { getStore } from "@/lib/store";

export const metadata: Metadata = { title: "TileTrack – Tile store POS & inventory (Next.js sample)", description: "Sample: custom sales, inventory & expense system on Next.js + Vercel + Neon" };

const links = [
  ["/", "Dashboard"],
  ["/pos", "New Sale (POS)"],
  ["/inventory", "Inventory & Forecast"],
  ["/reports", "Reports"],
  ["/expenses", "Expenses"],
  ["/invoices", "Invoices"],
  ["/proposal", "Why this stack"],
] as const;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const mode = getStore().mode;
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <nav className="side">
            <div className="logo">Tile<span>Track</span></div>
            {links.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
            <div className="foot">
              <span className={`mode ${mode}`}>{mode === "neon" ? "● Neon Postgres" : "● Demo data"}</span>
              <div style={{ marginTop: 8 }}>Sample build · Next.js + Vercel + Neon</div>
            </div>
          </nav>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
