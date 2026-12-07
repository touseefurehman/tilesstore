import { getStore } from "@/lib/store";
import { keepData, saveSettings, startFresh } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { TaxFields } from "./TaxFields";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page() {
  const store = getStore();
  const s = await store.getSettings();
  const counts = s.live ? null : await Promise.all([store.listSales(), store.listCustomers(), store.listExpenses(), store.listProducts()]);
  return (
    <>
      <h1>Settings</h1>
      <p className="sub">Your business details, tax rate and time zone.</p>
      <div className="grid g2" style={{ alignItems: "start" }}>
        <ActionForm action={saveSettings} submit="Save settings" className="card">
          <h2>Business details</h2>
          <p className="hint">Printed at the top of every invoice.</p>
          <label htmlFor="s-name">Business name</label><input id="s-name" name="businessName" required maxLength={120} defaultValue={s.businessName} />
          <label htmlFor="s-address">Address</label><textarea id="s-address" name="address" rows={2} maxLength={500} defaultValue={s.address} />
          <div className="grid g2">
            <div><label htmlFor="s-phone">Phone</label><input id="s-phone" name="phone" type="tel" maxLength={40} defaultValue={s.phone} /></div>
            <div><label htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" maxLength={200} defaultValue={s.email} /></div>
          </div>
          <label htmlFor="s-note">Message at the bottom of invoices</label><input id="s-note" name="invoiceNote" maxLength={500} defaultValue={s.invoiceNote} />
          <h2 style={{ marginTop: 22 }}>Tax and time zone</h2>
          <TaxFields province={s.province} timezone={s.timezone} taxes={s.taxes} />
          <label htmlFor="s-taxno">GST/HST number (and PST/QST if you have one)</label><input id="s-taxno" name="taxNumber" maxLength={120} placeholder="12345 6789 RT0001" defaultValue={s.taxNumber} />
          <p className="hint" style={{ marginTop: 8 }}>New rates apply to new sales only. The CRA requires your GST/HST number on sales of $100 or more.</p>
        </ActionForm>

        {counts && (
          <div className="card danger-zone">
            <h2>Clear sample data before going live</h2>
            <p>This store currently holds {num(counts[0].length)} sales, {num(counts[1].length)} customers, {num(counts[2].length)} expenses and {num(counts[3].length)} products. The app was set up with made-up examples, which will distort your reports.</p>
            <p>Clearing <b>permanently deletes every sale, invoice, customer, expense and stock adjustment</b>, including any real ones you have added. Invoice numbers restart at 1.</p>
            <ActionForm action={startFresh} submit="Delete sample data" danger pendingText="Deleting…" confirm="Permanently delete this data? It cannot be undone.">
              <label className="check"><input type="checkbox" name="products" value="1" /> Also delete all products</label>
              <label htmlFor="s-confirm">Type DELETE to confirm</label><input id="s-confirm" name="confirm" autoComplete="off" required />
            </ActionForm>
            <hr />
            <p>Already using real data? Keep everything and remove this box for good.</p>
            <ActionForm action={keepData} submit="Keep my data" ghost confirm="Keep all current data and remove this tool for good?"><></></ActionForm>
          </div>
        )}
      </div>
    </>
  );
}
