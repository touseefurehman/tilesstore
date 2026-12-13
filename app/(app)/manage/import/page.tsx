import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { productLists } from "../products/ProductFields";
import { Importer } from "./Importer";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const store = getStore();
  const [all, settings] = await Promise.all([store.listProducts(), store.getSettings()]);
  const products = all.filter((p) => p.active);
  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      <h1>Supplier invoices</h1>
      <p className="sub">Upload the PDF invoice a supplier sent you. Each line is matched to your products — pick the right one or add it as new — then the stock and the purchase are recorded together.</p>
      <Importer products={products} lists={productLists(products)} buyer={settings.businessName} currency={settings.supplierCurrency} rate={settings.supplierRate} />
    </>
  );
}
