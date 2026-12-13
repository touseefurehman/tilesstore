import { getStore } from "@/lib/store";
import { currentUser } from "@/lib/auth";
import { cloverStatus } from "@/lib/clover";
import { OpenPayments } from "@/components/OpenPayments";
import { POS } from "./POS";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const sp = await searchParams;
  const store = getStore();
  const [all, customers, settings] = await Promise.all([store.listProducts(), store.listCustomers(), store.getSettings()]);
  const [clover, open, user] = await Promise.all([cloverStatus(), store.openCards(), currentUser()]);
  const limits = user?.role === "cashier" ? { maxPct: settings.cashierMaxDiscount, free: settings.cashierCanGiveFree } : null;
  const products = all.filter((p) => p.active);
  const options = customers.map(({ id, name, phone }) => ({ id, name, phone })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <h1>New Sale</h1>
      <p className="sub">Tap the items sold, take the payment, then complete the sale. Stock and the invoice update automatically.</p>
      <OpenPayments list={open.map((c) => ({ id: c.id, amountCents: c.amountCents, note: c.note ?? "", when: new Date(c.createdAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }) }))} />
      <POS machine={clover.ready} taxes={settings.taxes} products={products} customers={options} initial={options.find((c) => c.id === Number(sp.customer))} rounding={settings.cashRounding} limits={limits} />
    </>
  );
}
