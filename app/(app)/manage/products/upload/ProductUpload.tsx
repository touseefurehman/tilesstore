"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { importProducts } from "@/app/actions";
import { parseCsv, readProductSheet, type ImportRow } from "@/lib/productCsv";
import { money, num } from "@/lib/format";

export function ProductUpload({ skus }: { skus: string[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [file, setFile] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    setErr(""); setOk(""); setRows(null);
    if (!f) return;
    if (!/\.csv$/i.test(f.name) && f.type !== "text/csv") return setErr("Save the spreadsheet as CSV first (in Excel: File → Save As → CSV; in Zoho: Export → CSV).");
    const { rows, missing } = readProductSheet(parseCsv(await f.text()), skus);
    if (missing.length) return setErr(`The first row needs column names, including ${missing.map((m) => (m === "name" ? '"Item Name"' : '"Selling Price"')).join(" and ")}.`);
    if (!rows.length) return setErr("That file has no products in it.");
    setFile(f.name); setRows(rows);
  }

  const good = rows?.filter((r) => !r.problem) ?? [];
  const fresh = good.filter((r) => !r.exists).length;
  const categories = [...new Set(good.map((r) => r.category))].sort();

  async function save() {
    setErr(""); setBusy(true);
    try {
      const r = await importProducts(good.map(({ sku, name, category, unit, supplier, costCents, priceCents, minStock, stock }) => ({ sku, name, category, unit, supplier, costCents, priceCents, minStock, stock })));
      if (r.error) setErr(r.error);
      else { setOk(r.ok ?? "Imported."); setRows(null); router.refresh(); }
    } catch { setErr("No reply from the server. Check Products before trying again, in case it was saved."); }
    setBusy(false);
  }

  return (
    <div className="form-wide">
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>1. Choose the file</h2>
        <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <p className="hint" style={{ margin: "10px 0 0" }}>
          Columns read: Item Name, SKU, Category Name, Unit, Purchase Price, Selling Price, Reorder Level, Stock On Hand, Manufacturer (other names such as Name, Category, Cost, Price and Vendor work too).
          Products without a SKU get one made from their name. A SKU that is already saved updates that product&apos;s name, prices and category, but <b>not its stock</b>.
        </p>
      </div>
      {ok && <div className="msg ok" role="status">{ok}</div>}
      {err && <div className="msg err" role="alert" style={{ marginBottom: 16 }}>{err}</div>}

      {rows && (
        <div className="card table-card">
          <div className="row between wrap" style={{ marginBottom: 12 }}>
            <div>
              <h2 style={{ margin: 0 }}>2. Check {file}</h2>
              <small className="mute">{num(fresh)} new · {num(good.length - fresh)} already saved (will be updated) · {num(rows.length - good.length)} skipped · {categories.length} categories: {categories.join(", ")}</small>
            </div>
            <button type="button" className="btn" disabled={busy || !good.length} onClick={save}>{busy ? "Importing…" : `Import ${num(good.length)} product${good.length === 1 ? "" : "s"}`}</button>
          </div>
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Unit</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Stock</th><th className="r">Min</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={r.problem ? { opacity: 0.55 } : undefined}>
                  <td><b>{r.name || "—"}</b><br /><small className="mute">{r.sku}{r.skuMade && " (made from the name)"}{r.supplier && ` · ${r.supplier}`}</small></td>
                  <td>{r.category}</td><td>{r.unit}</td>
                  <td className="r">{money(r.costCents)}</td><td className="r">{Number.isNaN(r.priceCents) ? "—" : money(r.priceCents)}</td>
                  <td className="r">{r.exists ? <span className="mute">kept</span> : num(r.stock)}</td><td className="r">{r.minStock}</td>
                  <td>{r.problem ? <span className="badge b-bad">Skipped: {r.problem}</span> : r.exists ? <span className="badge b-warn">Update</span> : <span className="badge b-ok">New</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
