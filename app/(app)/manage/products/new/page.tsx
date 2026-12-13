import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { createProduct } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ProductFields, productLists } from "../ProductFields";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const [products, settings] = await Promise.all([getStore().listProducts(), getStore().getSettings()]);
  const lists = productLists(products);
  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      <h1>Add product</h1>
      <p className="sub">It appears in the POS, inventory forecast and reports right away.</p>
      <div className="note form-narrow" style={{ marginBottom: 16 }}>Have a supplier invoice? <Link href="/manage/import"><u>Read it from a PDF or photo</u></Link> to add its products and stock in one go.</div>
      <ActionForm action={createProduct} submit="Create product" className="card form-narrow">
        <ProductFields lists={lists} withStock defaultMinStock={settings.defaultMinStock} />
      </ActionForm>
    </>
  );
}
