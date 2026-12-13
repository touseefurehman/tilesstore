import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { deleteExpense, updateExpense } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";

const OPERATING = ["Rent", "Utilities", "Payroll", "Insurance", "Processing fees", "Marketing", "Supplies", "Other"];

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { id } = await params;
  const store = getStore();
  const [expenses, products] = await Promise.all([store.listExpenses(), store.listProducts()]);
  const e = expenses.find((x) => x.id === Number(id));
  if (!e) notFound();
  const product = e.productId ? products.find((p) => p.id === e.productId) : undefined;
  const cats = OPERATING.includes(e.category) ? OPERATING : [e.category, ...OPERATING];

  return (
    <>
      <p><Link href="/expenses" style={{ color: "var(--mute)" }}>← All expenses</Link></p>
      <h1>Edit expense</h1>
      <p className="sub">
        {e.kind === "inventory" ? "Inventory purchase" : "Operating expense"} · {money(e.amountCents)}
        {product && e.qty ? <> · added {e.qty} × <Link href={`/manage/products/${product.id}`} style={{ textDecoration: "underline" }}>{product.name}</Link> to stock</> : null}
      </p>
      <div className="grid g2" style={{ alignItems: "start" }}>
        <ActionForm action={updateExpense} submit="Save changes" className="card">
          <input type="hidden" name="id" value={e.id} />
          <div className="grid g2">
            <div><label>Date</label><input type="date" name="date" required defaultValue={e.date} /></div>
            <div><label>Amount ($)</label><input name="amount" required inputMode="decimal" defaultValue={(e.amountCents / 100).toFixed(2)} /></div>
          </div>
          <div style={{ marginTop: 10 }}><label>Vendor</label><input name="vendor" required maxLength={200} defaultValue={e.vendor} /></div>
          <div style={{ marginTop: 10 }}>
            <label>Category</label>
            {e.kind === "inventory"
              ? <><input name="category" defaultValue={e.category} readOnly /></>
              : <select name="category" defaultValue={e.category}>{cats.map((c) => <option key={c}>{c}</option>)}</select>}
          </div>
          <div style={{ marginTop: 10 }}><label>Description</label><input name="description" maxLength={500} defaultValue={e.description} /></div>
          {e.kind === "inventory" && <p style={{ fontSize: 12, color: "var(--mute)", margin: "10px 0 0" }}>To change the product or quantity received, delete this purchase and add it again.</p>}
        </ActionForm>
        <div className="card">
          <h2>Delete expense</h2>
          <p style={{ color: "var(--mute)", marginTop: 0 }}>
            {e.kind === "inventory" && e.qty ? `This also removes the ${e.qty} units it added from stock.` : "This removes it from all reports."}
          </p>
          <ActionForm action={deleteExpense} submit="Delete expense" danger pendingText="Deleting…" confirm="Delete this expense? This cannot be undone.">
            <input type="hidden" name="id" value={e.id} />
          </ActionForm>
        </div>
      </div>
    </>
  );
}
