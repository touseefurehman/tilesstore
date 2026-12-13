import type { Product } from "@/lib/types";

const UNITS = ["box", "bag", "pack", "piece", "sq ft", "pail", "roll"];

/** Lists offered while typing, taken from the products already saved. */
export const productLists = (products: Product[]) => {
  const u = (f: (p: Product) => string) => [...new Set(products.map(f).filter(Boolean))].sort();
  return { categories: u((p) => p.category), subcategories: u((p) => p.subcategory), suppliers: u((p) => p.supplier) };
};

export function ProductFields({ p, lists, withStock, defaultMinStock = 0 }: { p?: Product; lists: ReturnType<typeof productLists>; withStock?: boolean; defaultMinStock?: number }) {
  const { categories, subcategories, suppliers } = lists;
  const d = (c: number | undefined) => (c === undefined ? "" : (c / 100).toFixed(2));
  return (
    <>
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className="grid g2">
        <div><label>Name</label><input name="name" required maxLength={200} defaultValue={p?.name} /></div>
        <div><label>SKU</label><input name="sku" required maxLength={40} defaultValue={p?.sku} style={{ textTransform: "uppercase" }} /></div>
      </div>
      <div className="grid g2" style={{ marginTop: 10 }}>
        <div>
          <label>Category</label>
          <input name="category" required maxLength={80} list="categories" placeholder="e.g. Tile, Setting materials" defaultValue={p?.category} />
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div>
          <label>Type (optional)</label>
          <input name="subcategory" maxLength={80} list="subcategories" placeholder="e.g. Porcelain, Grout" defaultValue={p?.subcategory} />
          <datalist id="subcategories">{subcategories.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 10 }}>
        <div>
          <label>Supplier</label>
          <input name="supplier" maxLength={120} list="suppliers" defaultValue={p?.supplier} />
          <datalist id="suppliers">{suppliers.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div>
          <label>Sold by (unit)</label>
          <input name="unit" required maxLength={30} list="units" defaultValue={p?.unit ?? "box"} />
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 10 }}>
        <div><label>Cost per unit ($)</label><input name="cost" required inputMode="decimal" pattern="\$?[0-9,]+(\.[0-9]{1,2})?" defaultValue={d(p?.costCents)} /></div>
        <div><label>Selling price per unit ($)</label><input name="price" required inputMode="decimal" pattern="\$?[0-9,]+(\.[0-9]{1,2})?" defaultValue={d(p?.priceCents)} /></div>
      </div>
      <div className="grid g2" style={{ marginTop: 10 }}>
        <div><label>Minimum stock (low-stock alert)</label><input name="minStock" type="number" min={0} step={1} required defaultValue={p?.minStock ?? defaultMinStock} /></div>
        {withStock && <div><label>Opening stock</label><input name="stock" type="number" min={0} step={1} required defaultValue={0} /></div>}
      </div>
    </>
  );
}
