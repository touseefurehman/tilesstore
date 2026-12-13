import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { Filters } from "@/components/Filters";
import { flat } from "@/lib/filters";
import type { Product } from "@/lib/types";
import { money, num, plural } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { deleted, ...sp } = flat(await searchParams);
  const all = await getStore().listProducts();
  const show = sp.show === "archived" ? "archived" : sp.show === "all" ? "all" : "active";
  const q = (sp.q ?? "").trim().toLowerCase();
  const categories = [...new Set(all.map((p) => p.category))].sort();
  const margin = (p: Product) => (p.priceCents ? (p.priceCents - p.costCents) / p.priceCents : 0);
  const order: Record<string, (a: Product, b: Product) => number> = {
    cat: (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name),
    stock: (a, b) => a.stock - b.stock, price: (a, b) => b.priceCents - a.priceCents, margin: (a, b) => margin(b) - margin(a),
  };
  const list = all
    .filter((p) => (show === "all" ? true : show === "archived" ? !p.active : p.active))
    .filter((p) => !sp.cat || p.category === sp.cat)
    .filter((p) => !q || `${p.name} ${p.sku} ${p.category} ${p.subcategory} ${p.supplier}`.toLowerCase().includes(q))
    .filter((p) => !sp.stock || (sp.stock === "out" ? p.stock <= 0 : (sp.stock === "low") === p.stock <= p.minStock))
    .sort(order[sp.sort] ?? order.cat);
  const tab = (v: string, label: string) => {
    const { show: _, ...rest } = sp;
    const u = new URLSearchParams({ ...rest, ...(v !== "active" ? { show: v } : {}) });
    return <Link className={show === v ? "on" : ""} href={`/manage/products${u.size ? `?${u}` : ""}`}>{label}</Link>;
  };
  const stockValue = all.filter((p) => p.active).reduce((a, p) => a + p.stock * p.costCents, 0);

  return (
    <>
      {deleted && <div className="msg ok">Product deleted.</div>}
      <div className="row between wrap">
        <div>
          <h1>Products</h1>
          <p className="sub">Add, edit, re-price, adjust stock and archive the products you sell.</p>
        </div>
        <div className="row"><Link className="btn ghost" href="/manage/products/upload">Import product list</Link><Link className="btn ghost" href="/manage/import">Read supplier invoice</Link><Link className="btn" href="/manage/products/new">+ Add product</Link></div>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Active products</div><div className="v">{all.filter((p) => p.active).length}</div></div>
        <div className="card kpi"><div className="l">Archived</div><div className="v">{all.filter((p) => !p.active).length}</div></div>
        <div className="card kpi"><div className="l">Low stock</div><div className="v" style={{ color: "var(--bad)" }}>{all.filter((p) => p.active && p.stock <= p.minStock).length}</div></div>
        <div className="card kpi"><div className="l">Stock value (at cost)</div><div className="v">{money(stockValue)}</div></div>
      </div>

      <Filters action="/manage/products" params={sp} keep={["show"]} fields={[
        { type: "search", name: "q", label: "Name or SKU" },
        { type: "select", name: "cat", label: "Category", any: "All categories", options: categories.map((c) => [c, c]) },
        { type: "select", name: "stock", label: "Stock", any: "Any level", options: [["low", "Low stock"], ["out", "Out of stock"], ["ok", "Above minimum"]] },
        { type: "select", name: "sort", label: "Sort by", options: [["cat", "Category"], ["name", "Name A–Z"], ["stock", "Lowest stock"], ["price", "Highest price"], ["margin", "Highest margin"]] },
      ]} />
      <div className="card table-card">
        <div className="row between wrap" style={{ marginBottom: 12 }}>
          <div className="tabs" style={{ margin: 0 }}>{tab("active", "Active")}{tab("archived", "Archived")}{tab("all", "All")}</div>
        </div>
        <table>
          <thead><tr><th>Product</th><th>Category</th><th>Supplier</th><th className="r">Stock</th><th className="r">Min</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Margin</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} style={p.active ? undefined : { opacity: 0.6 }}>
                <td><Link href={`/manage/products/${p.id}`}><b>{p.name}</b></Link><br /><small style={{ color: "var(--mute)" }}>{p.sku}</small></td>
                <td>{p.category}{p.subcategory && <><br /><small className="mute">{p.subcategory}</small></>}</td>
                <td>{p.supplier || <span className="mute">—</span>}</td>
                <td className="r"><b>{num(p.stock)}</b> <small>{plural(p.unit)}</small></td>
                <td className="r">{p.minStock}</td>
                <td className="r">{money(p.costCents)}</td>
                <td className="r">{money(p.priceCents)}</td>
                <td className="r">{p.priceCents ? `${(((p.priceCents - p.costCents) / p.priceCents) * 100).toFixed(0)}%` : "—"}</td>
                <td>{!p.active ? <span className="badge b-mute">Archived</span> : p.stock <= p.minStock ? <span className="badge b-bad">Low stock</span> : <span className="badge b-ok">OK</span>}</td>
                <td className="r"><Link className="btn ghost sm" href={`/manage/products/${p.id}`}>Manage</Link></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={10} style={{ color: "var(--mute)", textAlign: "center", padding: 30 }}>No products match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
