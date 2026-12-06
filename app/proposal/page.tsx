import Link from "next/link";

const rows: [string, string, string, string][] = [
  ["“Pick items sold → Clover → invoice → stock” in one screen", "yes|Built exactly around this flow", "mid|Possible, but Clover is not a built-in terminal; needs a custom module/connector", "no|Manual: 3 tools, 3 entries"],
  ["Automatic stock deduction after payment confirmed", "yes|Triggered by Clover’s approval", "yes|Native once payments are wired up", "no|Manual"],
  ["Low-stock alerts & minimum levels", "yes|Built in (dashboard + inventory)", "yes|Reordering rules", "mid|Limited on free plan"],
  ["1 / 3 / 6-month run-out forecast from history", "yes|Tailored model incl. seasonality", "mid|Reordering rules; true forecasting needs extra apps/config", "no|Not available"],
  ["Best / slow / most-profitable, monthly-quarterly-yearly, year-over-year", "yes|Exactly the reports asked for", "mid|Standard reports + setup; custom views take work", "no|Spreadsheets"],
  ["Receipt upload → auto-fill expense", "yes|AI vision (reads photo/PDF)", "mid|OCR is a paid add-on service", "no|Manual"],
  ["Per-user licence fees", "yes|None — you pay for hosting only", "no|Per-user pricing on hosted plans", "yes|Free tier"],
  ["Learning curve for a family-run store", "yes|One simple screen, no training manual", "mid|Large ERP with many menus to learn", "mid|Current mess"],
  ["Full accounting, payroll, HR, e-commerce out of the box", "mid|Not included (can add later)", "yes|Odoo’s strength", "no|—"],
];

const cell = (s: string) => { const [c, t] = s.split("|"); return <td><span className={c}>{c === "yes" ? "✔" : c === "no" ? "✘" : "◐"}</span> <small>{t}</small></td>; };

export default function Page() {
  return (
    <>
      <div className="hero">
        <h1>Built for your store — not a generic ERP</h1>
        <p>You asked for one thing above all: <b>select what was sold on a screen, and have the invoice, Clover payment and inventory update by themselves.</b> This sample does exactly that, running on Next.js, hosted on Vercel, with data in Neon Postgres.</p>
        <span className="pill">Next.js (React)</span><span className="pill">Vercel hosting</span><span className="pill">Neon Postgres</span><span className="pill">Clover payments</span><span className="pill">AI receipt reading</span>
      </div>

      <div className="grid g3" style={{ marginTop: 16 }}>
        <div className="card"><h2>⚡ Fast & simple</h2><p>Big tap-friendly buttons, works on a tablet at the counter or a phone in the warehouse. Staff learn it in minutes.</p></div>
        <div className="card"><h2>💸 Low running cost</h2><p>No per-user licences. Vercel and Neon both start on free tiers and scale with usage, so the store pays for what it actually uses.</p></div>
        <div className="card"><h2>🔒 You own it</h2><p>Your code, your database. Export to CSV any time. Add features later (barcode scanner, online catalog, customer portal) without switching platforms.</p></div>
      </div>

      <div className="card" style={{ marginTop: 16, overflowX: "auto" }}>
        <h2>Requirement-by-requirement</h2>
        <table className="cmp">
          <thead><tr><th style={{ textAlign: "left" }}>Requirement</th><th>This Next.js app</th><th>Odoo</th><th>Today (Zoho free + Excel)</th></tr></thead>
          <tbody>{rows.map(([r, a, b, c]) => <tr key={r}><td>{r}</td>{cell(a)}{cell(b)}{cell(c)}</tr>)}</tbody>
        </table>
        <p style={{ fontSize: 13, color: "var(--mute)" }}>Odoo is a strong, mature product — if you later need full accounting or payroll it is worth revisiting. For this store’s stated priorities, a focused app is faster to adopt and cheaper to run.</p>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>How it fits together</h2>
          <ul className="list">
            <li><span><b>Next.js</b> — one codebase for screens + server logic</span></li>
            <li><span><b>Vercel</b> — push to Git → live in ~1 minute, HTTPS, preview links for every change</span></li>
            <li><span><b>Neon</b> — serverless Postgres, branch-able, free tier, automatic backups/point-in-time restore</span></li>
            <li><span><b>Clover</b> — REST / Pay Display API sends the total to the reader and confirms payment</span></li>
            <li><span><b>AI vision</b> — reads receipts → vendor, date, total, line items</span></li>
          </ul>
        </div>
        <div className="card">
          <h2>Proposed phases</h2>
          <ul className="list">
            <li><span><b>1.</b> Products, stock, POS screen, invoices (this demo, on real data)</span></li>
            <li><span><b>2.</b> Clover integration + payment-confirmed stock deduction</span></li>
            <li><span><b>3.</b> Reports, low-stock alerts, run-out forecast</span></li>
            <li><span><b>4.</b> Expenses + AI receipt reading</span></li>
            <li><span><b>5.</b> Import existing Zoho products/stock, staff training, go-live</span></li>
          </ul>
        </div>
      </div>
      <p style={{ marginTop: 16 }}><Link className="btn" href="/pos">Try a sale →</Link> <Link className="btn ghost" href="/inventory">See the forecast</Link></p>
    </>
  );
}
