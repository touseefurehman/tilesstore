import Link from "next/link";
import { getStore } from "@/lib/store";
import { money, num, plural } from "@/lib/format";

export const dynamic = "force-dynamic";

type SP = { q?: string; show?: string; cat?: string; deleted?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const all = await getStore().listProducts();
  const show = sp.show === "archived" ? "archived" : sp.show === "all" ? "all" : "active";
  const q = (sp.q ?? "").trim().toLowerCase();
  const categories = [...new Set(all.map((p) => p.category))].sort();
  const list = all
    .filter((p) => (show === "all" ? true : show === "archived" ? !p.active : p.active))
    .filter((p) => !sp.cat || p.category === sp.cat)
    .filter((p) => !q || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const tab = (v: string, label: string) => {
    const u = new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.cat ? { cat: sp.cat } : {}), ...(v !== "active" ? { show: v } : {}) });
    return <Link className={show === v ? "on" : ""} href={`/manage/products${u.size ? `?${u}` : ""}`}>{label}</Link>;
  };
  const stockValue = all.filter((p) => p.active).reduce((a, p) => a + p.stock * p.costCents, 0);

  return (
    <>
      {sp.deleted && <div className="msg ok">Product deleted.</div>}
      <div className="row between wrap">
        <div>
          <h1>Manage Products</h1>
          <p className="sub">Add, edit, re-price, adjust stock and archive the products you sell.</p>
        </div>
        <Link className="btn" href="/manage/products/new">+ Add product</Link>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Active products</div><div className="v">{all.filter((p) => p.active).length}</div></div>
        <div className="card kpi"><div className="l">Archived</div><div className="v">{all.filter((p) => !p.active).length}</div></div>
        <div className="card kpi"><div className="l">Low stock</div><div className="v" style={{ color: "var(--bad)" }}>{all.filter((p) => p.active && p.stock <= p.minStock).length}</div></div>
        <div className="card kpi"><div className="l">Stock value (at cost)</div><div className="v">{money(stockValue)}</div></div>
      </div>

      <div className="card" style={{ overflowX: "auto" }}>
        <div className="row between wrap" style={{ marginBottom: 12 }}>
          <div className="tabs" style={{ margin: 0 }}>{tab("active", "Active")}{tab("archived", "Archived")}{tab("all", "All")}</div>
          <form className="row wrap" method="get">
            {show !== "active" && <input type="hidden" name="show" value={show} />}
            <select name="cat" defaultValue={sp.cat ?? ""} style={{ width: 180 }}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            <input name="q" placeholder="Search name or SKU" defaultValue={sp.q} style={{ width: 220 }} />
            <button className="btn ghost">Filter</button>
          </form>
        </div>
        <table>
          <thead><tr><th>Product</th><th>Category</th><th className="r">Stock</th><th className="r">Min</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Margin</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} style={p.active ? undefined : { opacity: 0.6 }}>
                <td><Link href={`/manage/products/${p.id}`}><b>{p.name}</b></Link><br /><small style={{ color: "var(--mute)" }}>{p.sku}</small></td>
                <td>{p.category}</td>
                <td className="r"><b>{num(p.stock)}</b> <small>{plural(p.unit)}</small></td>
                <td className="r">{p.minStock}</td>
                <td className="r">{money(p.costCents)}</td>
                <td className="r">{money(p.priceCents)}</td>
                <td className="r">{p.priceCents ? `${(((p.priceCents - p.costCents) / p.priceCents) * 100).toFixed(0)}%` : "—"}</td>
                <td>{!p.active ? <span className="badge b-mute">Archived</span> : p.stock <= p.minStock ? <span className="badge b-bad">Low stock</span> : <span className="badge b-ok">OK</span>}</td>
                <td className="r"><Link className="btn ghost sm" href={`/manage/products/${p.id}`}>Manage</Link></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={9} style={{ color: "var(--mute)", textAlign: "center", padding: 30 }}>No products match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
