import { getStore } from "@/lib/store";
import { POS } from "./POS";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const store = getStore();
  const [all, customers] = await Promise.all([store.listProducts(), store.listCustomers()]);
  const products = all.filter((p) => p.active);
  const options = customers.map(({ id, name, phone }) => ({ id, name, phone })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <h1>New Sale</h1>
      <p className="sub">Tap the items sold. One button sends the total to the Clover reader; once the card is approved, stock is deducted and the invoice is created automatically.</p>
      <POS products={products} customers={options} initial={options.find((c) => c.id === Number(sp.customer))} />
    </>
  );
}
