import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { adjustStock, deleteProduct, setProductActive, updateProduct } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { money, num, plural, dateShort } from "@/lib/format";
import { ProductFields, productLists } from "../ProductFields";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const store = getStore();
  const [products, sales, expenses] = await Promise.all([store.listProducts(), store.listSales(), store.listExpenses()]);
  const p = products.find((x) => x.id === Number(id));
  if (!p) notFound();
  const history = await store.listAdjustments(p.id);
  const lists = productLists(products);

  const yearAgo = Date.now() - 365 * 864e5;
  let sold12 = 0, revenue12 = 0, profit12 = 0;
  for (const s of sales) if (+new Date(s.createdAt) >= yearAgo) for (const i of s.items) if (i.productId === p.id) {
    sold12 += i.qty; revenue12 += i.qty * i.unitPriceCents; profit12 += i.qty * (i.unitPriceCents - i.unitCostCents);
  }
  const purchases = expenses.filter((e) => e.productId === p.id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10);
  const used = sales.some((s) => s.items.some((i) => i.productId === p.id)) || expenses.some((e) => e.productId === p.id);

  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      {sp.saved && <div className="msg ok">Product created.</div>}
      <div className="row between wrap">
        <div>
          <h1>{p.name} {!p.active && <span className="badge b-mute">Archived</span>}</h1>
          <p className="sub">{p.sku} · {[p.category, p.subcategory].filter(Boolean).join(" › ")} · sold by the {p.unit}{p.supplier && ` · from ${p.supplier}`}</p>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">In stock</div><div className="v" style={p.stock <= p.minStock ? { color: "var(--bad)" } : undefined}>{num(p.stock)}</div><div className="d">{plural(p.unit)} · min {p.minStock}</div></div>
        <div className="card kpi"><div className="l">Sold (12 mo)</div><div className="v">{num(sold12)}</div><div className="d">{plural(p.unit)}</div></div>
        <div className="card kpi"><div className="l">Revenue (12 mo)</div><div className="v">{money(revenue12)}</div></div>
        <div className="card kpi"><div className="l">Gross profit (12 mo)</div><div className="v">{money(profit12)}</div></div>
      </div>

      <div className="grid g2" style={{ alignItems: "start" }}>
        <ActionForm action={updateProduct} submit="Save changes" className="card">
          <h2>Details & pricing</h2>
          <ProductFields p={p} lists={lists} />
          <p style={{ fontSize: 12, color: "var(--mute)", margin: "10px 0 0" }}>Price changes apply to new sales only; past invoices keep the price they were sold at.</p>
        </ActionForm>

        <div className="grid">
          <ActionForm action={adjustStock} submit="Apply stock change" className="card">
            <h2>Adjust stock</h2>
            <input type="hidden" name="id" value={p.id} />
            <div className="grid g2">
              <div>
                <label>Action</label>
                <select name="mode" defaultValue="add">
                  <option value="add">Add to stock (+)</option>
                  <option value="remove">Remove from stock (−)</option>
                  <option value="set">Set exact count (stock-take)</option>
                </select>
              </div>
              <div><label>Quantity ({plural(p.unit)})</label><input name="qty" type="number" min={0} step={1} required /></div>
            </div>
            <div style={{ marginTop: 10 }}>
              <label>Reason</label>
              <input name="reason" required maxLength={200} list="reasons" placeholder="e.g. Broken in storage" />
              <datalist id="reasons">{["Stock-take correction", "Damaged / broken", "Returned by customer", "Returned to supplier", "Received delivery", "Sample / display"].map((r) => <option key={r} value={r} />)}</datalist>
            </div>
            <p style={{ fontSize: 12, color: "var(--mute)", margin: "8px 0 0" }}>For supplier purchases, use <Link href={`/expenses?product=${p.id}`} style={{ textDecoration: "underline" }}>Expenses → Inventory purchase</Link> so the cost is recorded too.</p>
          </ActionForm>

          <div className="card">
            <h2>Stock history</h2>
            {history.length ? (
              <ul className="list">{history.slice(0, 15).map((h) => (
                <li key={h.id}><span>{h.reason}<br /><small style={{ color: "var(--mute)" }}>{dateShort(h.createdAt)}</small></span><b style={{ color: h.delta > 0 ? "var(--ok)" : "var(--bad)" }}>{h.delta > 0 ? "+" : ""}{h.delta}</b></li>
              ))}</ul>
            ) : <p style={{ color: "var(--mute)", margin: 0 }}>No manual adjustments yet.</p>}
            {purchases.length > 0 && <>
              <h2 style={{ marginTop: 16 }}>Recent purchases</h2>
              <ul className="list">{purchases.map((e) => (
                <li key={e.id}><span><Link href={`/expenses/${e.id}`}>{e.vendor}</Link><br /><small style={{ color: "var(--mute)" }}>{dateShort(e.date + "T12:00:00")}</small></span><span>+{e.qty} · {money(e.amountCents)}</span></li>
              ))}</ul>
            </>}
          </div>

          <div className="card">
            <h2>{p.active ? "Archive" : "Restore"}</h2>
            <p style={{ color: "var(--mute)", marginTop: 0 }}>
              {p.active ? "Archived products disappear from the POS and reorder suggestions but stay in reports and invoices." : "Restoring puts the product back in the POS and forecasts."}
            </p>
            <ActionForm action={setProductActive} submit={p.active ? "Archive product" : "Restore product"} ghost confirm={p.active ? `Archive ${p.name}?` : undefined}>
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="active" value={p.active ? "0" : "1"} />
            </ActionForm>
            {!used && <>
              <h2 style={{ marginTop: 18 }}>Delete</h2>
              <p style={{ color: "var(--mute)", marginTop: 0 }}>This product has never been sold or purchased, so it can be removed completely.</p>
              <ActionForm action={deleteProduct} submit="Delete permanently" danger pendingText="Deleting…" confirm={`Permanently delete ${p.name}? This cannot be undone.`}>
                <input type="hidden" name="id" value={p.id} />
              </ActionForm>
            </>}
          </div>
        </div>
      </div>
    </>
  );
}
