"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { savePurchase, type PurchaseLine } from "@/app/actions";
import { readInvoiceText, type ReadInvoice } from "@/lib/invoiceText";
import { readPdf } from "@/lib/pdfText";
import { closest } from "@/lib/match";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";

type NewProduct = NonNullable<PurchaseLine["newProduct"]>;
type Row = {
  description: string; sku: string; unit: string;
  qty: string; cost: string; // as typed
  choice: number | "new" | null; // a product id, a new product, or not chosen yet
  updateCost: boolean;
  np: Omit<NewProduct, "priceCents"> & { price: string };
  skip: boolean;
  free: boolean; // free of charge (FOC): stock added at no cost
};
/** Invoice header. Costs are typed in the invoice's currency; `rate` turns them into CAD. */
type Head = { supplier: string; invoiceNo: string; date: string; totalCents: number; currency: string; rate: string; extra: string; spread: boolean };

const today = () => new Date().toLocaleDateString("en-CA");
const toCents = (s: string) => { const n = Number(String(s).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
/** A fresh header in the currency picked in Settings → Inventory & suppliers. */
const blankHead = (currency = "CAD", rate = ""): Head => ({ supplier: "", invoiceNo: "", date: today(), totalCents: 0, currency, rate: currency === "CAD" ? "1" : rate, extra: "", spread: true });
const fx = (cents: number, cur: string) => `${cur === "CAD" ? "" : `${cur} `}${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What each kept line really costs in CAD: converted, with freight and fees shared out by line value if asked. */
function landed(rows: Row[], head: Head) {
  const rate = head.currency === "CAD" ? 1 : Number(head.rate);
  const value = (r: Row) => (r.skip || r.free ? 0 : (Number(r.qty) || 0) * (toCents(r.cost) || 0));
  const all = rows.reduce((a, r) => a + value(r), 0);
  const extra = head.spread ? toCents(head.extra) || 0 : 0;
  return rows.map((r) => {
    const qty = Number(r.qty) || 0;
    const totalCad = Math.round((value(r) + (all ? (extra * value(r)) / all : 0)) * (rate > 0 ? rate : 0));
    return { totalCad, unitCad: qty ? Math.round(totalCad / qty) : 0 };
  });
}

export function Importer({ products, lists, buyer, currency = "CAD", rate = "" }: { products: Product[]; lists: { categories: string[]; subcategories: string[]; suppliers: string[] }; buyer: string; currency?: string; rate?: string }) {
  const fresh = () => blankHead(currency, rate);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [head, setHead] = useState<Head>(fresh);
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState<Record<number, string>>({});

  function load(data: ReadInvoice) {
    setHead({ ...fresh(), supplier: data.supplier, invoiceNo: data.invoiceNo, date: data.date || today(), totalCents: data.totalCents, currency: data.currency, rate: data.currency === "CAD" ? "1" : data.currency === currency ? rate : "", extra: data.extraCents ? (data.extraCents / 100).toFixed(2) : "" });
    setRows(data.lines.map((l) => {
      const best = closest(products, l.description, l.sku, 1)[0];
      return {
        description: l.description, sku: l.sku, unit: l.unit, qty: String(l.qty), cost: (l.unitCostCents / 100).toFixed(2),
        choice: best && best.score >= 10 ? best.product.id : null, updateCost: !l.free, skip: false, free: l.free,
        np: { name: l.description, sku: l.sku, category: "", subcategory: "", unit: l.unit.toLowerCase() || "box", price: "", minStock: 0 },
      };
    }));
    setSearch({});
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr(""); setOk(""); setBusy(true);
    const r = await readPdf(file, (pages) => readInvoiceText(pages, buyer));
    setBusy(false);
    if (!r.data) return setErr(r.error ?? "The invoice could not be read.");
    if (!r.data.lines.length) {
      load(r.data);
      addBlank();
      return setErr("No product lines were recognised on this invoice (a line needs quantity × price = amount). The details found are filled in: add the lines by hand.");
    }
    load(r.data);
    setOk(`Read ${r.data.lines.length} line${r.data.lines.length === 1 ? "" : "s"} from ${file.name}. Check every line against the invoice before saving.`);
  }

  const set = (i: number, change: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...change } : r)));
  const setNp = (i: number, change: Partial<Row["np"]>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, np: { ...r.np, ...change } } : r)));
  const addBlank = () => setRows((rs) => [...rs, { description: "", sku: "", unit: "", qty: "1", cost: "", choice: null, updateCost: true, skip: false, free: false, np: { name: "", sku: "", category: "", subcategory: "", unit: "box", price: "", minStock: 0 } }]);

  const live = rows.filter((r) => !r.skip);
  const foreign = head.currency !== "CAD";
  const rateOk = !foreign || Number(head.rate) > 0;
  const cad = landed(rows, head);
  const total = live.filter((r) => !r.free).reduce((a, r) => a + (Number(r.qty) || 0) * (toCents(r.cost) || 0), 0);
  const totalCad = cad.reduce((a, c, i) => a + (rows[i].skip ? 0 : c.totalCad), 0);

  async function save() {
    setErr(""); setOk("");
    if (!rateOk) return setErr(`Enter the exchange rate: how many Canadian dollars one ${head.currency} cost.`);
    if (Number.isNaN(toCents(head.extra || "0"))) return setErr("Freight and other charges must be an amount like 112.00.");
    const lines: PurchaseLine[] = [];
    for (const [n, r] of rows.entries()) {
      if (r.skip) continue;
      const qty = Number(r.qty), unitCostCents = toCents(r.cost);
      if (!Number.isInteger(qty) || qty < 1) return setErr(`Line ${n + 1}: enter a whole-number quantity.`);
      if (Number.isNaN(unitCostCents) && !r.free) return setErr(`Line ${n + 1}: enter the unit cost.`);
      const costs = { unitCostCents: cad[n].unitCad, amountCents: cad[n].totalCad, free: r.free };
      if (r.choice === null) return setErr(`Line ${n + 1}: pick one of your products, or add it as new.`);
      if (r.choice === "new") {
        const priceCents = toCents(r.np.price);
        if (Number.isNaN(priceCents) || !r.np.price) return setErr(`Line ${n + 1}: enter the selling price for the new product.`);
        lines.push({ productId: null, newProduct: { ...r.np, priceCents }, qty, ...costs, updateCost: false });
      } else lines.push({ productId: r.choice, qty, ...costs, updateCost: r.updateCost && !r.free });
    }
    setBusy(true);
    try {
      const note = foreign ? `${head.currency} at ${head.rate}` : "";
      const res = await savePurchase({ supplier: head.supplier, invoiceNo: head.invoiceNo, date: head.date, note, lines });
      if (res.error) setErr(res.error);
      else { setOk(res.ok ?? "Saved."); setRows([]); setHead(fresh()); router.refresh(); }
    } catch { setErr("No reply from the server. Check Expenses before trying again, in case it was saved."); }
    setBusy(false);
  }

  return (
    <div className="form-wide">
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>1. Upload the invoice</h2>
        <input type="file" accept="application/pdf" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        <p className="hint" style={{ margin: "8px 0 0" }}>PDF invoices made by a computer are read on this device: nothing is uploaded. Scans and photos have no text in them, so enter their lines by hand.</p>
        {busy && !rows.length && <p className="note" style={{ marginTop: 10 }}>Reading the invoice…</p>}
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
            <div className="grid g3" style={{ marginTop: 10 }}>
              <div><label>Prices are in</label><select value={head.currency} onChange={(e) => setHead({ ...head, currency: e.target.value, rate: e.target.value === "CAD" ? "1" : e.target.value === currency ? rate : "" })}>{[...new Set(["CAD", "USD", "EUR", "CNY", head.currency])].map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
              {foreign && <div><label>1 {head.currency} = how many CAD</label><input inputMode="decimal" placeholder="e.g. 1.38 (from your bank)" value={head.rate} onChange={(e) => setHead({ ...head, rate: e.target.value })} /></div>}
              <div><label>Freight, pallets &amp; fees ({head.currency})</label><input inputMode="decimal" placeholder="0.00" value={head.extra} onChange={(e) => setHead({ ...head, extra: e.target.value })} /></div>
            </div>
            <label className="check"><input type="checkbox" checked={head.spread} onChange={(e) => setHead({ ...head, spread: e.target.checked })} />Add freight and fees to the products&apos; cost, shared by line value (gives your true landed cost per unit)</label>
            {foreign && <p className="hint" style={{ margin: "6px 0 0" }}>Type costs as printed on the invoice. They are converted to CAD when saved.</p>}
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
                    <div><label>Unit cost ({head.currency})</label><input inputMode="decimal" disabled={r.free} value={r.free ? "0.00" : r.cost} onChange={(e) => set(i, { cost: e.target.value })} /></div>
                    <div><label>Your cost per unit (CAD)</label><input readOnly value={rateOk ? money(cad[i].unitCad) : "enter the rate"} title={rateOk ? `Line total ${money(cad[i].totalCad)}` : undefined} /></div>
                  </div>
                  <label className="check"><input type="checkbox" checked={r.free} onChange={(e) => set(i, { free: e.target.checked, updateCost: !e.target.checked })} />Free of charge (FOC): add to stock at no cost</label>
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
                  {chosen && !r.free && rateOk && cad[i].unitCad !== chosen.costCents && (
                    <label className="check"><input type="checkbox" checked={r.updateCost} onChange={(e) => set(i, { updateCost: e.target.checked })} />Update {chosen.name}&apos;s cost from {money(chosen.costCents)} to {money(cad[i].unitCad)}</label>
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
                <b>Products kept: {fx(total, head.currency)}{(toCents(head.extra) || 0) > 0 && ` + ${fx(toCents(head.extra), head.currency)} freight & fees`}</b>
                {rateOk && <b> → {money(totalCad)} CAD{!head.spread && (toCents(head.extra) || 0) > 0 && " (freight not included)"}</b>}
                {head.totalCents > 0 && <small className="mute"> · invoice total {fx(head.totalCents, head.currency)}</small>}
              </div>
              <button type="button" className="btn" disabled={busy || !live.length} onClick={save}>{busy ? "Saving…" : `Save ${live.length} line${live.length === 1 ? "" : "s"} and add stock`}</button>
            </div>
            {err && <div className="msg err" role="alert">{err}</div>}
            <p className="hint" style={{ margin: "8px 0 0" }}>Each line is recorded as an inventory purchase under Expenses (in CAD), and the quantity is added to stock. Lines bought by the bag or pallet add that many units: match them to a product sold the same way, or change the quantity to the units you sell.</p>
          </div>
        </>
      )}
      {err && !rows.length && <div className="msg err" role="alert">{err}</div>}
    </div>
  );
}
