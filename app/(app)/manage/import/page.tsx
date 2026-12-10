import Link from "next/link";
import { getStore } from "@/lib/store";
import { productLists } from "../products/ProductFields";
import { Importer } from "./Importer";

export const dynamic = "force-dynamic";

export default async function Page() {
  const products = (await getStore().listProducts()).filter((p) => p.active);
  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      <h1>Supplier invoices</h1>
      <p className="sub">Upload the invoice a supplier gave you (PDF or photo). Each line is matched to your products — pick the right one or add it as new — then the stock and the purchase are recorded together.</p>
      <Importer products={products} lists={productLists(products)} ready={!!process.env.ANTHROPIC_API_KEY} />
    </>
  );
}
