import Link from "next/link";
import { getStore } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { logout } from "@/app/login/actions";

const links = [
  ["/", "Dashboard"],
  ["/pos", "New Sale (POS)"],
  ["/inventory", "Inventory & Forecast"],
  ["/reports", "Reports"],
  ["/expenses", "Expenses"],
  ["/invoices", "Invoices"],
  ["/customers", "Customers"],
  ["/manage/products", "Manage Products"],
  ["/proposal", "Why this stack"],
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const mode = getStore().mode;
  return (
    <div className="shell">
      <nav className="side">
        <div className="logo">Tile<span>Track</span></div>
        {links.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
        <div className="foot">
          <span className={`mode ${mode}`}>{mode === "neon" ? "● Neon Postgres" : "● Demo data"}</span>
          <div style={{ marginTop: 10 }}>Signed in as <b style={{ color: "#e9e5dd" }}>{user}</b></div>
          <form action={logout} style={{ marginTop: 8 }}>
            <button className="btn ghost sm" style={{ width: "100%" }}>Sign out</button>
          </form>
        </div>
      </nav>
      <main>{children}</main>
    </div>
  );
}
