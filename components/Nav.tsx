"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Role } from "@/lib/session";

const GROUPS: [string, [string, string, string][]][] = [
  ["Sell", [
    ["/", "Dashboard", "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"],
    ["/pos", "New sale", "M3 4h2l2.5 12h11L21 7H6M9 20h.01M18 20h.01"],
    ["/invoices", "Sales & invoices", "M6 2h9l5 5v15H6zM14 2v6h6M9 13h7M9 17h7"],
    ["/accounts", "Open accounts", "M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"],
    ["/customers", "Customers", "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"],
  ]],
  ["Stock", [
    ["/inventory", "Inventory & forecast", "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"],
    ["/manage/products", "Products", "M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z"],
    ["/manage/import", "Supplier invoices", "M12 3v12M7 10l5 5 5-5M4 21h16"],
  ]],
  ["Money", [
    ["/expenses", "Expenses", "M2 6h20v12H2zM2 10h20M6 15h4"],
    ["/reports", "Reports", "M4 20V10M10 20V4M16 20v-7M22 20H2"],
  ]],
  ["Files", [["/documents", "Documents", "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"]]],
  ["Store", [
    ["/staff", "Staff & access", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"],
    ["/settings", "Settings", "M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4"],
  ]],
];
/** A cashier's menu: only the pages they can open (see lib/access.ts). */
const CASHIER: typeof GROUPS = [
  ["Sell", [
    ["/", "Home", GROUPS[0][1][0][2]],
    ["/pos", "New sale", GROUPS[0][1][1][2]],
    ["/invoices", "My sales", GROUPS[0][1][2][2]],
  ]],
];

export function Nav({ children, role }: { children: React.ReactNode; role: Role }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="menu-btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
      <div id="menu" className={open ? "menu open" : "menu"}>
        {(role === "cashier" ? CASHIER : GROUPS).map(([title, links]) => (
          <div key={title} className="nav-group">
            <div className="nav-title">{title}</div>
            {links.map(([href, text, d]) => {
              const on = href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
              return <Link key={href} href={href} className={on ? "on" : ""} aria-current={on ? "page" : undefined} onClick={() => setOpen(false)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>{text}</Link>;
            })}
          </div>
        ))}
        {children}
      </div>
    </>
  );
}
