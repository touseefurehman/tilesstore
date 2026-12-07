import { getStore } from "@/lib/store";
import { POS } from "./POS";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const store = getStore();
  const [all, customers, settings] = await Promise.all([store.listProducts(), store.listCustomers(), store.getSettings()]);
  const products = all.filter((p) => p.active);
  const options = customers.map(({ id, name, phone }) => ({ id, name, phone })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <h1>New Sale</h1>
      <p className="sub">Tap the items sold, take the payment, then complete the sale. Stock and the invoice update automatically.</p>
      <POS taxes={settings.taxes} products={products} customers={options} initial={options.find((c) => c.id === Number(sp.customer))} />
    </>
  );
}
