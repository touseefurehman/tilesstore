import Link from "next/link";
import { getStore } from "@/lib/store";
import { createProduct } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ProductFields } from "../ProductFields";

export const dynamic = "force-dynamic";

export default async function Page() {
  const categories = [...new Set((await getStore().listProducts()).map((p) => p.category))].sort();
  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      <h1>Add product</h1>
      <p className="sub">It appears in the POS, inventory forecast and reports right away.</p>
      <ActionForm action={createProduct} submit="Create product" className="card form-narrow">
        <ProductFields categories={categories} withStock />
      </ActionForm>
    </>
  );
}
