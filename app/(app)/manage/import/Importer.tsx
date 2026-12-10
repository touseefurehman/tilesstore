"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { savePurchase, scanSupplierInvoice, type PurchaseLine } from "@/app/actions";
import { closest } from "@/lib/match";
import { money } from "@/lib/format";
import type { ReadInvoice } from "@/lib/reader";
import type { Product } from "@/lib/types";

type NewProduct = NonNullable<PurchaseLine["newProduct"]>;
type Row = {
  description: string; sku: string; unit: string;
  qty: string; cost: string; // as typed
  choice: number | "new" | null; // a product id, a new product, or not chosen yet
  updateCost: boolean;
  np: Omit<NewProduct, "priceCents"> & { price: string };
  skip: boolean;
};

const today = () => new Date().toLocaleDateString("en-CA");
const toCents = (s: string) => { const n = Number(String(s).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };

export function Importer({ products, lists, ready }: { products: Product[]; lists: { categories: string[]; subcategories: string[]; suppliers: string[] }; ready: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [head, setHead] = useState({ supplier: "", invoiceNo: "", date: today(), totalCents: 0 });
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState<Record<number, string>>({});

  function load(data: ReadInvoice) {
    setHead({ supplier: data.supplier, invoiceNo: data.invoiceNo, date: data.date || today(), totalCents: data.totalCents });
    setRows(data.lines.map((l) => {
      const best = closest(products, l.description, l.sku, 1)[0];
      return {
        description: l.description, sku: l.sku, unit: l.unit, qty: String(l.qty), cost: (l.unitCostCents / 100).toFixed(2),
        choice: best && best.score >= 10 ? best.product.id : null, updateCost: true, skip: false,
        np: { name: l.description, sku: l.sku, category: "", subcategory: "", unit: l.unit.toLowerCase() || "box", price: "", minStock: 0 },
      };
    }));
    setSearch({});
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr(""); setOk(""); setBusy(true);
    const f = new FormData();
    f.set("file", file);
    try {
      const r = await scanSupplierInvoice(f);
      if (r.data) load(r.data); else setErr(r.error ?? "The invoice could not be read.");
    } catch { setErr("No reply from the server. Try again."); }
    setBusy(false);
  }

  const set = (i: number, change: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...change } : r)));
  const setNp = (i: number, change: Partial<Row["np"]>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, np: { ...r.np, ...change } } : r)));
  const addBlank = () => setRows((rs) => [...rs, { description: "", sku: "", unit: "", qty: "1", cost: "", choice: null, updateCost: true, skip: false, np: { name: "", sku: "", category: "", subcategory: "", unit: "box", price: "", minStock: 0 } }]);

  const live = rows.filter((r) => !r.skip);
  const total = live.reduce((a, r) => a + (Number(r.qty) || 0) * (toCents(r.cost) || 0), 0);

  async function save() {
    setErr(""); setOk("");
    const lines: PurchaseLine[] = [];
    for (const [n, r] of rows.entries()) {
      if (r.skip) continue;
      const qty = Number(r.qty), unitCostCents = toCents(r.cost);
      if (!Number.isInteger(qty) || qty < 1) return setErr(`Line ${n + 1}: enter a whole-number quantity.`);
      if (Number.isNaN(unitCostCents)) return setErr(`Line ${n + 1}: enter the unit cost.`);
      if (r.choice === null) return setErr(`Line ${n + 1}: pick one of your products, or add it as new.`);
      if (r.choice === "new") {
        const priceCents = toCents(r.np.price);
        if (Number.isNaN(priceCents) || !r.np.price) return setErr(`Line ${n + 1}: enter the selling price for the new product.`);
        lines.push({ productId: null, newProduct: { ...r.np, priceCents }, qty, unitCostCents, updateCost: false });
      } else lines.push({ productId: r.choice, qty, unitCostCents, updateCost: r.updateCost });
    }
    setBusy(true);
    try {
      const res = await savePurchase({ ...head, lines });
      if (res.error) setErr(res.error);
      else { setOk(res.ok ?? "Saved."); setRows([]); setHead({ supplier: "", invoiceNo: "", date: today(), totalCents: 0 }); router.refresh(); }
    } catch { setErr("No reply from the server. Check Expenses before trying again, in case it was saved."); }
    setBusy(false);
  }

  return (
    <div className="form-wide">
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>1. Upload the invoice</h2>
        {!ready && <div className="note" style={{ marginBottom: 10 }}>Automatic reading needs an <code>ANTHROPIC_API_KEY</code> in the server settings. You can still enter the lines by hand below.</div>}
        <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" disabled={busy || !ready} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        {busy && !rows.length && <p className="note" style={{ marginTop: 10 }}>Reading the invoice… this can take up to a minute for long invoices.</p>}
        {!rows.length && <button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={addBlank}>Or enter lines by hand</button>}
      </div>
      {ok && <div className="msg ok" role="status">{ok}</div>}

      {rows.length > 0 && (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <h2>2. Check the invoice details</h2>
            <div className="grid g3">
              <div><label>Supplier</label><input list="imp-suppliers" maxLength={120} value={head.supplier} onChange={(e) => setHead({ ...head, supplier: e.target.value })} /><datalist id="imp-suppliers">{lists.suppliers.map((s) => <option key={s} value={s} />)}</datalist></div>
              <div><label>Invoice number</label><input maxLength={60} value={head.invoiceNo} onChange={(e) => setHead({ ...head, invoiceNo: e.target.value })} /></div>
              <div><label>Date</label><input type="date" value={head.date} onChange={(e) => setHead({ ...head, date: e.target.value })} /></div>
            </div>
          </div>

          <h2>3. Match each line to your products</h2>
          <datalist id="imp-categories">{lists.categories.map((s) => <option key={s} value={s} />)}</datalist>
          <datalist id="imp-subcategories">{lists.subcategories.map((s) => <option key={s} value={s} />)}</datalist>
          {rows.map((r, i) => {
            const q = search[i] ?? "";
            const matches = closest(products, q || `${r.description} ${r.sku}`, q ? "" : r.sku);
            const chosen = typeof r.choice === "number" ? products.find((p) => p.id === r.choice) : undefined;
            if (chosen && !matches.some((m) => m.product.id === chosen.id)) matches.unshift({ product: chosen, score: 1 });
            return (
              <div key={i} className={`imp-line ${r.skip ? "" : r.choice === null ? "todo" : "done"}`} style={r.skip ? { opacity: 0.5 } : undefined}>
                <div className="row between wrap">
                  <div><b>{r.description || `Line ${i + 1}`}</b>{r.sku && <small className="mute"> · {r.sku}</small>}{r.unit && <small className="mute"> · {r.unit}</small>}</div>
                  <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={r.skip} onChange={(e) => set(i, { skip: e.target.checked })} />Skip this line</label>
                </div>
                {!r.skip && <>
                  <div className="grid g3" style={{ marginTop: 8 }}>
                    <div><label>Quantity</label><input inputMode="numeric" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} /></div>
                    <div><label>Unit cost ($)</label><input inputMode="decimal" value={r.cost} onChange={(e) => set(i, { cost: e.target.value })} /></div>
                    <div><label>Line total</label><input readOnly value={money((Number(r.qty) || 0) * (toCents(r.cost) || 0))} /></div>
                  </div>
                  <label style={{ marginTop: 10 }}>Closest products — pick one</label>
                  <input placeholder="Search your products…" value={q} onChange={(e) => setSearch({ ...search, [i]: e.target.value })} />
                  <div className="match">
                    {matches.map((m) => (
                      <button key={m.product.id} type="button" className={r.choice === m.product.id ? "on" : ""} onClick={() => set(i, { choice: m.product.id })}>
                        <b>{m.product.name}</b><br /><small className="mute">{m.product.sku} · cost now {money(m.product.costCents)}</small>
                      </button>
                    ))}
                    {!matches.length && <small className="mute" style={{ padding: 6 }}>No close match.</small>}
                    <button type="button" className={r.choice === "new" ? "on" : ""} onClick={() => set(i, { choice: "new" })}><b>+ Add as a new product</b></button>
                  </div>
                  {chosen && toCents(r.cost) !== chosen.costCents && (
                    <label className="check"><input type="checkbox" checked={r.updateCost} onChange={(e) => set(i, { updateCost: e.target.checked })} />Update {chosen.name}&apos;s cost from {money(chosen.costCents)} to {money(toCents(r.cost) || 0)}</label>
                  )}
                  {r.choice === "new" && (
                    <div className="grid g3" style={{ marginTop: 6 }}>
                      <div><label>Name (your own)</label><input maxLength={200} value={r.np.name} onChange={(e) => setNp(i, { name: e.target.value })} /></div>
                      <div><label>SKU</label><input maxLength={40} style={{ textTransform: "uppercase" }} value={r.np.sku} onChange={(e) => setNp(i, { sku: e.target.value })} /></div>
                      <div><label>Category</label><input list="imp-categories" maxLength={80} value={r.np.category} onChange={(e) => setNp(i, { category: e.target.value })} /></div>
                      <div><label>Type (optional)</label><input list="imp-subcategories" maxLength={80} value={r.np.subcategory} onChange={(e) => setNp(i, { subcategory: e.target.value })} /></div>
                      <div><label>Sold by (unit)</label><input maxLength={30} value={r.np.unit} onChange={(e) => setNp(i, { unit: e.target.value })} /></div>
                      <div><label>Selling price ($)</label><input inputMode="decimal" value={r.np.price} onChange={(e) => setNp(i, { price: e.target.value })} /></div>
                    </div>
                  )}
                </>}
              </div>
            );
          })}
          <button type="button" className="btn ghost sm" onClick={addBlank}>+ Add a line</button>

          <div className="card" style={{ marginTop: 16 }}>
            <div className="row between wrap">
              <div>
                <b>Total of the lines kept: {money(total)}</b>
                {head.totalCents > 0 && <small className="mute"> · invoice total {money(head.totalCents)} (may include tax and freight)</small>}
              </div>
              <button type="button" className="btn" disabled={busy || !live.length} onClick={save}>{busy ? "Saving…" : `Save ${live.length} line${live.length === 1 ? "" : "s"} and add stock`}</button>
            </div>
            {err && <div className="msg err" role="alert">{err}</div>}
            <p className="hint" style={{ margin: "8px 0 0" }}>Each line is recorded as an inventory purchase under Expenses, and the quantity is added to stock.</p>
          </div>
        </>
      )}
      {err && !rows.length && <div className="msg err" role="alert">{err}</div>}
    </div>
  );
}
