import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { cloverStatus } from "@/lib/clover";
import { disconnectClover, saveMachine, keepData, saveSettings, startFresh } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { TaxFields } from "./TaxFields";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ clover?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { clover: cloverMsg } = await searchParams;
  const store = getStore();
  const s = await store.getSettings();
  const clover = await cloverStatus();
  const counts = s.live ? null : await Promise.all([store.listSales(), store.listCustomers(), store.listExpenses(), store.listProducts()]);
  return (
    <>
      <h1>Settings</h1>
      <p className="sub">Your business details, tax rate and time zone.</p>
      <div className="grid g2" style={{ alignItems: "start" }}>
        <ActionForm action={saveSettings} submit="Save settings" className="card">
          <h2>Business details</h2>
          <p className="hint">Printed at the top of every invoice. <Link href="/settings/invoice" style={{ color: "var(--brand)", fontWeight: 600 }}>Change invoice colours →</Link></p>
          <label htmlFor="s-name">Business name</label><input id="s-name" name="businessName" required maxLength={120} defaultValue={s.businessName} />
          <label htmlFor="s-address">Address</label><textarea id="s-address" name="address" rows={2} maxLength={500} defaultValue={s.address} />
          <div className="grid g2">
            <div><label htmlFor="s-phone">Phone</label><input id="s-phone" name="phone" type="tel" maxLength={40} defaultValue={s.phone} /></div>
            <div><label htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" maxLength={200} defaultValue={s.email} /></div>
          </div>
          <label htmlFor="s-note">Message at the bottom of invoices</label><input id="s-note" name="invoiceNote" maxLength={500} defaultValue={s.invoiceNote} />
          <label htmlFor="s-policy">Return policy (printed on invoices)</label><textarea id="s-policy" name="returnPolicy" rows={5} maxLength={1500} defaultValue={s.returnPolicy} />
          <p className="hint" style={{ marginTop: 6 }}>One point per line. Put **stars** around words to print them in bold.</p>
          <h2 style={{ marginTop: 22 }}>Tax and time zone</h2>
          <TaxFields province={s.province} timezone={s.timezone} taxes={s.taxes} />
          <label htmlFor="s-taxno">GST/HST number (and PST/QST if you have one)</label><input id="s-taxno" name="taxNumber" maxLength={120} placeholder="12345 6789 RT0001" defaultValue={s.taxNumber} />
          <p className="hint" style={{ marginTop: 8 }}>New rates apply to new sales only. The CRA requires your GST/HST number on sales of $100 or more.</p>
        </ActionForm>

        <div className="grid">
        <div className="card">
          <h2>Card machine (Clover) {clover.ready ? <span className="badge b-ok">Connected</span> : <span className="badge b-mute">Not connected</span>} {clover.configured && !clover.live && <span className="badge b-warn">Test mode</span>}</h2>
          {cloverMsg && <div className={cloverMsg === "connected" ? "msg ok" : "msg err"} style={{ margin: "0 0 12px" }}>{cloverMsg === "connected" ? "Clover account connected." : cloverMsg}</div>}
          {!clover.configured ? <p style={{ margin: 0 }}>Clover keys haven&apos;t been added to the server yet. Until then, take card payments on the machine by hand and record them as Card.</p>
            : !clover.connected ? <><p style={{ marginTop: 0 }}>Sign in to the store&apos;s Clover account to let Emir send payments to the machine.</p><a className="btn" href="/api/clover/connect">Connect Clover</a></>
            : <>
              <ActionForm action={saveMachine} submit="Save and test" pendingText="Testing…">
                <label htmlFor="s-dev">Machine serial number</label><input id="s-dev" name="cloverDevice" required maxLength={40} autoComplete="off" defaultValue={clover.device} />
                <p className="hint" style={{ margin: "6px 0 0" }}>On the machine&apos;s label, usually starting with C. Cloud Pay Display must be open on the machine.</p>
              </ActionForm>
              <ActionForm action={disconnectClover} submit="Disconnect Clover" ghost confirm="Disconnect the card machine?"><></></ActionForm>
            </>}
        </div>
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
      </div>
    </>
  );
}
