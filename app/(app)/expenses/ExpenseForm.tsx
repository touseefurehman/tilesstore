"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveExpense } from "@/app/actions";
import type { Product } from "@/lib/types";

export function ExpenseForm({ products, defaultProduct, defaultQty }: { products: Product[]; defaultProduct?: number; defaultQty?: number }) {
  const router = useRouter();
  const p0 = products.find((p) => p.id === defaultProduct);
  const [kind, setKind] = useState<"inventory" | "operating">(p0 ? "inventory" : "operating");
  const [vendor, setVendor] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState(p0 ? "Inventory purchase" : "Utilities");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(p0 && defaultQty ? String(((p0.costCents * defaultQty) / 100).toFixed(2)) : "");
  const [productId, setProductId] = useState<number | "">(p0?.id ?? "");
  const [qty, setQty] = useState<number | "">(defaultQty ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    await saveExpense({ date, vendor, kind, category: kind === "inventory" ? "Inventory purchase" : category, description: description || (kind === "inventory" ? "Inventory purchase" : category), amountCents: Math.round(parseFloat(amount) * 100), productId: kind === "inventory" && productId ? +productId : null, qty: kind === "inventory" && qty ? +qty : null });
    setBusy(false); setVendor(""); setDescription(""); setAmount(""); setQty(""); setProductId("");
    router.replace("/expenses"); router.refresh();
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Add expense</h2>
      <div className="grid g2">
        <div><label>Type</label><select value={kind} onChange={(e) => setKind(e.target.value as "inventory" | "operating")}><option value="operating">Operating expense</option><option value="inventory">Inventory purchase</option></select></div>
        <div><label>Date</label><input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div style={{ marginTop: 10 }}><label>Vendor</label><input required value={vendor} onChange={(e) => setVendor(e.target.value)} /></div>
      {kind === "operating" ? (
        <div style={{ marginTop: 10 }}><label>Category</label><select value={category} onChange={(e) => setCategory(e.target.value)}>{["Rent", "Utilities", "Payroll", "Insurance", "Processing fees", "Marketing", "Supplies", "Other"].map((c) => <option key={c}>{c}</option>)}</select></div>
      ) : (
        <div className="grid g2" style={{ marginTop: 10 }}>
          <div><label>Product (adds to stock)</label><select value={productId} onChange={(e) => setProductId(e.target.value ? +e.target.value : "")}><option value="">— none —</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label>Quantity received</label><input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value ? +e.target.value : "")} /></div>
        </div>
      )}
      <div style={{ marginTop: 10 }}><label>Description</label><input value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div style={{ marginTop: 10 }}><label>Total ($)</label><input required type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={busy}>{busy ? "Saving…" : "Save expense"}</button>
    </form>
  );
}
