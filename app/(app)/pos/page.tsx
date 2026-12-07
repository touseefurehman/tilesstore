import { getStore } from "@/lib/store";
import { POS } from "./POS";

export const dynamic = "force-dynamic";

export default async function Page() {
  const products = (await getStore().listProducts()).filter((p) => p.active);
  return (
    <>
      <h1>New Sale</h1>
      <p className="sub">Tap the items sold. One button sends the total to the Clover reader; once the card is approved, stock is deducted and the invoice is created automatically.</p>
      <POS products={products} />
    </>
  );
}
