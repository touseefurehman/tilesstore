import Link from "next/link";
import { getStore } from "@/lib/store";
import { ProductUpload } from "./ProductUpload";

export const dynamic = "force-dynamic";

export default async function Page() {
  const products = await getStore().listProducts();
  return (
    <>
      <p><Link href="/manage/products" style={{ color: "var(--mute)" }}>← All products</Link></p>
      <h1>Import a product list</h1>
      <p className="sub">Upload a spreadsheet saved as CSV, such as Zoho Inventory&apos;s item export. You&apos;ll see every product before anything is saved.</p>
      <ProductUpload skus={products.map((p) => p.sku)} />
    </>
  );
}
