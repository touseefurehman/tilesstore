import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { cloverStatus } from "@/lib/clover";
import { disconnectClover, saveMachine, keepData, saveSettings, startFresh } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ACTIVITY_KINDS } from "@/lib/activity";
import { INVOICE_PRESETS } from "@/lib/invoiceTheme";
import { SUPPLIER_CURRENCIES } from "@/lib/settings";
import { num } from "@/lib/format";
import { getPastRevenue } from "@/lib/pastRevenue";
import { TaxFields } from "./TaxFields";
import { CategoryRow, SettingsNav, Switch, type NavGroup } from "./SettingsBits";

export const dynamic = "force-dynamic";

const GROUPS: NavGroup[] = [
  { title: "Store", items: [{ id: "business", label: "Business profile", hint: "name address phone email website legal" }, { id: "tax", label: "Taxes & region", hint: "gst pst hst province time zone" }] },
  { title: "Selling", items: [{ id: "invoices", label: "Invoices & receipts", hint: "return policy message colours sku served" }, { id: "checkout", label: "Checkout", hint: "cash rounding discount limit free items cashier" }, { id: "card", label: "Card machine", hint: "clover terminal payments" }] },
  { title: "Products", items: [{ id: "categories", label: "Categories", hint: "rename merge remove sales page" }, { id: "inventory", label: "Inventory & suppliers", hint: "low stock alert currency usd exchange rate" }] },
  { title: "Team", items: [{ id: "security", label: "Staff & security", hint: "cashier accounts sign out session password" }, { id: "activity", label: "Activity log", hint: "audit history who changed" }] },
  { title: "Data", items: [{ id: "past", label: "Past revenue", hint: "history monthly totals before app 2023 2024 2025 year over year chart" }, { id: "data", label: "Data & backups", hint: "export csv download sample delete" }] },
];

const Section = ({ id, title, text, children, side }: { id: string; title: string; text: string; children: React.ReactNode; side?: React.ReactNode }) => (
  <section id={id} className="card set-sec">
    <header className="set-sec-h">
      <div><h2>{title}</h2><p>{text}</p></div>
      {side}
    </header>
    {children}
  </section>
);
const SectionField = ({ name }: { name: string }) => <input type="hidden" name="section" value={name} />;

export default async function Page({ searchParams }: { searchParams: Promise<{ clover?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const { clover: cloverMsg } = await searchParams;
  const store = getStore();
  const [s, clover, products, staff, recent, past] = await Promise.all([store.getSettings(), cloverStatus(), store.listProducts(), store.listStaff(), store.listActivity(6), getPastRevenue()]);
  const pastYears = Object.keys(past);
  const counts = s.live ? null : await Promise.all([store.listSales(), store.listCustomers(), store.listExpenses()]);

  const cats = new Map<string, { total: number; active: number }>();
  for (const p of products) { const c = cats.get(p.category) ?? { total: 0, active: 0 }; c.total++; if (p.active) c.active++; cats.set(p.category, c); }
  const catNames = [...cats.keys()].sort((a, b) => a.localeCompare(b));
  const look = INVOICE_PRESETS.find((p) => JSON.stringify(p.theme) === JSON.stringify(s.invoiceTheme))?.name ?? "Custom colours";
  const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <>
      <h1>Settings</h1>
      <p className="sub">Everything about how {s.businessName} runs: your details, invoices, checkout rules, products, staff and data.</p>
      <div className="set">
        <SettingsNav groups={GROUPS} />
        <div className="set-body">

          <Section id="business" title="Business profile" text="Printed at the top of every invoice.">
            <ActionForm action={saveSettings} submit="Save business profile">
              <SectionField name="business" />
              <div className="grid g2">
                <div><label htmlFor="s-name">Business name</label><input id="s-name" name="businessName" required maxLength={120} defaultValue={s.businessName} /></div>
                <div><label htmlFor="s-legal">Legal name <span className="mute">(if different)</span></label><input id="s-legal" name="legalName" maxLength={160} placeholder="e.g. Emir Construction Corp." defaultValue={s.legalName} /></div>
              </div>
              <label htmlFor="s-address" style={{ marginTop: 10 }}>Address</label><textarea id="s-address" name="address" rows={2} maxLength={500} defaultValue={s.address} />
              <div className="grid g3" style={{ marginTop: 10 }}>
                <div><label htmlFor="s-phone">Phone</label><input id="s-phone" name="phone" type="tel" maxLength={40} defaultValue={s.phone} /></div>
                <div><label htmlFor="s-email">Email</label><input id="s-email" name="email" type="email" maxLength={200} defaultValue={s.email} /></div>
                <div><label htmlFor="s-web">Website</label><input id="s-web" name="website" maxLength={200} placeholder="emirtile.ca" defaultValue={s.website} /></div>
              </div>
            </ActionForm>
          </Section>

          <Section id="tax" title="Taxes & region" text="Tax rates charged at checkout, and the time zone that decides which day a sale belongs to.">
            <ActionForm action={saveSettings} submit="Save taxes & region">
              <SectionField name="tax" />
              <TaxFields province={s.province} timezone={s.timezone} taxes={s.taxes} />
              <label htmlFor="s-taxno" style={{ marginTop: 10 }}>GST/HST number (and PST/QST if you have one)</label><input id="s-taxno" name="taxNumber" maxLength={120} placeholder="12345 6789 RT0001" defaultValue={s.taxNumber} />
              <p className="hint" style={{ marginTop: 8 }}>New rates apply to new sales only. The CRA requires your GST/HST number on invoices of $100 or more.</p>
            </ActionForm>
          </Section>

          <Section id="invoices" title="Invoices & receipts" text="What customers see on the invoice you print or save as PDF."
            side={<Link href="/settings/invoice" className="set-look" title="Change invoice colours">
              <span className="set-look-sw" style={{ background: s.invoiceTheme.band }} /><span className="set-look-sw" style={{ background: s.invoiceTheme.headBg }} /><span className="set-look-sw" style={{ background: s.invoiceTheme.total }} />
              <span><b>{look}</b><small>Change colours →</small></span>
            </Link>}>
            <ActionForm action={saveSettings} submit="Save invoice settings">
              <SectionField name="invoices" />
              <label htmlFor="s-note">Message at the bottom</label><input id="s-note" name="invoiceNote" maxLength={500} defaultValue={s.invoiceNote} />
              <label htmlFor="s-policy" style={{ marginTop: 10 }}>Return policy</label><textarea id="s-policy" name="returnPolicy" rows={5} maxLength={1500} defaultValue={s.returnPolicy} />
              <p className="hint" style={{ margin: "6px 0 10px" }}>One point per line. Put **stars** around words to print them in bold.</p>
              <Switch name="invoiceShowSku" title="Show product codes (SKU)" text="Printed under each product name." defaultChecked={s.invoiceShowSku} />
              <Switch name="invoiceShowServedBy" title="Show who served the customer" text="Adds “Served by” with the cashier’s name." defaultChecked={s.invoiceShowServedBy} />
            </ActionForm>
          </Section>

          <Section id="checkout" title="Checkout" text="Rules for the New sale screen. Limits apply to cashiers. The admin can always give any discount.">
            <ActionForm action={saveSettings} submit="Save checkout rules">
              <SectionField name="checkout" />
              <Switch name="cashRounding" title="Round cash payments to 5¢" text="Canada has no pennies. Cash totals are rounded to the nearest 5 cents (e.g. $10.02 → $10.00, $10.03 → $10.05). Card totals stay exact. The invoice shows the rounding." defaultChecked={s.cashRounding} />
              <Switch name="cashierCanGiveFree" title="Cashiers can give free items" text="Off: only the admin can mark items free (buy X, get one free)." defaultChecked={s.cashierCanGiveFree} />
              <div className="set-inline">
                <div><b>Biggest discount a cashier can give</b><small>Per line, compared with the normal price. 100% means no limit. Every discount still needs an approver’s name.</small></div>
                <div className="set-unit"><input name="cashierMaxDiscount" type="number" min={0} max={100} step={1} required defaultValue={s.cashierMaxDiscount} aria-label="Biggest cashier discount in percent" /><span>%</span></div>
              </div>
            </ActionForm>
          </Section>

          <Section id="card" title="Card machine (Clover)" text="Send card payments straight to the terminal."
            side={<span className="row">{clover.ready ? <span className="badge b-ok">Connected</span> : <span className="badge b-mute">Not connected</span>}{clover.configured && !clover.live && <span className="badge b-warn">Test mode</span>}</span>}>
            {cloverMsg && <div className={cloverMsg === "connected" ? "msg ok" : "msg err"} style={{ margin: "0 0 12px" }}>{cloverMsg === "connected" ? "Clover account connected." : cloverMsg}</div>}
            {!clover.configured ? <p style={{ margin: 0 }}>Clover keys haven&apos;t been added to the server yet. Until then, take card payments on the machine by hand and record them as Card.</p>
              : !clover.connected ? <><p style={{ marginTop: 0 }}>Sign in to the store&apos;s Clover account so the app can send payments to the machine.</p><a className="btn" href="/api/clover/connect">Connect Clover</a></>
              : <>
                <ActionForm action={saveMachine} submit="Save and test" pendingText="Testing…">
                  <label htmlFor="s-dev">Machine serial number</label><input id="s-dev" name="cloverDevice" required maxLength={40} autoComplete="off" defaultValue={clover.device} />
                  <p className="hint" style={{ margin: "6px 0 0" }}>On the machine&apos;s label, usually starting with C. Cloud Pay Display must be open on the machine.</p>
                </ActionForm>
                <ActionForm action={disconnectClover} submit="Disconnect Clover" ghost confirm="Disconnect the card machine?"><></></ActionForm>
              </>}
          </Section>

          <Section id="categories" title="Categories" text="The buttons on the sales page. A category appears when a product uses it and disappears when none do."
            side={<Link className="btn ghost sm" href="/manage/products/new">+ New product</Link>}>
            {catNames.length ? (
              <div className="table-wrap">
                <table className="set-cats">
                  <thead><tr><th>Category</th><th className="r">Products</th><th>Rename, or type another category to merge</th></tr></thead>
                  <tbody>{catNames.map((c) => <CategoryRow key={c} name={c} total={cats.get(c)!.total} active={cats.get(c)!.active} all={catNames} />)}</tbody>
                </table>
                <datalist id="set-cats">{catNames.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
            ) : <p className="mute">No products yet.</p>}
            <p className="hint" style={{ marginTop: 10 }}><b>Add a category:</b> type a new name in Category when adding a product or entering a supplier invoice. <b>Remove one:</b> merge it into another category. Its products move over and the button disappears from the sales page.</p>
          </Section>

          <Section id="inventory" title="Inventory & suppliers" text="Defaults for new products and for entering manufacturer invoices.">
            <ActionForm action={saveSettings} submit="Save inventory settings">
              <SectionField name="inventory" />
              <div className="set-inline">
                <div><b>Default low-stock alert</b><small>Filled in for new products. You are warned when stock falls to this number or below.</small></div>
                <div className="set-unit"><input name="defaultMinStock" type="number" min={0} step={1} required defaultValue={s.defaultMinStock} aria-label="Default low-stock alert" /></div>
              </div>
              <div className="set-inline">
                <div><b>Supplier invoice currency</b><small>Chosen first on Supplier invoices. Most manufacturer invoices are in USD.</small></div>
                <div className="set-unit"><select name="supplierCurrency" defaultValue={s.supplierCurrency} aria-label="Supplier invoice currency">{SUPPLIER_CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
              </div>
              <div className="set-inline">
                <div><b>Usual exchange rate</b><small>How many Canadian dollars one unit of that currency costs (from your bank). Filled in for you; change it per invoice when needed. Leave empty to type it every time.</small></div>
                <div className="set-unit"><span>1 = </span><input name="supplierRate" inputMode="decimal" maxLength={12} placeholder="1.38" defaultValue={s.supplierRate} aria-label="Exchange rate in CAD" /><span>CAD</span></div>
              </div>
            </ActionForm>
          </Section>

          <Section id="security" title="Staff & security" text="Who can sign in, and for how long."
            side={<Link className="btn ghost sm" href="/staff">Manage staff & admins</Link>}>
            <div className="set-stats">
              <div><b>{staff.filter((m) => m.active && m.role === "admin").length + 1}</b><small>admins (incl. owner)</small></div>
              <div><b>{staff.filter((m) => m.active && m.role === "cashier").length}</b><small>active cashier{staff.filter((m) => m.active && m.role === "cashier").length === 1 ? "" : "s"}</small></div>
              <div><b>{staff.filter((m) => !m.active).length}</b><small>turned off</small></div>
            </div>
            <p className="hint" style={{ margin: "0 0 12px" }}>Cashiers can only open New sale, their own sales and invoices, and their home page. Everything else is blocked on the server, even if they type the address.</p>
            <ActionForm action={saveSettings} submit="Save security settings">
              <SectionField name="security" />
              <div className="set-inline">
                <div><b>Sign out automatically after</b><small>Applies from the next sign-in. Shorter is safer on a shared counter computer.</small></div>
                <div className="set-unit"><select name="sessionHours" defaultValue={String(s.sessionHours)} aria-label="Sign out after">{[1, 2, 4, 8, 12, 24, 48, 72].map((h) => <option key={h} value={h}>{h} hour{h === 1 ? "" : "s"}</option>)}</select></div>
              </div>
            </ActionForm>
          </Section>

          <Section id="activity" title="Activity log" text="Every sale, change and sign-in, with who did it and when."
            side={<Link className="btn ghost sm" href="/settings/activity">Open full log</Link>}>
            {recent.length ? (
              <ul className="act-mini">
                {recent.map((a) => (
                  <li key={a.id}>
                    <span className={`act-dot k-${a.kind}`} />
                    <span className="act-mini-t"><b>{a.action}</b>{a.detail && <span> · {a.detail}</span>}</span>
                    <span className="mute">{a.actor || "—"} · {when(a.at)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mute" style={{ margin: 0 }}>Nothing recorded yet. Sales, changes and sign-ins appear here from now on.</p>}
            <p className="hint" style={{ margin: "10px 0 0" }}>Covers {Object.values(ACTIVITY_KINDS).join(", ").toLowerCase()}.</p>
          </Section>

          <Section id="past" title="Past revenue" text="Monthly revenue from before you used this app, so Reports can compare this year with earlier years."
            side={<Link className="btn ghost sm" href="/settings/past-revenue">{pastYears.length ? "Edit past revenue" : "Enter past revenue"}</Link>}>
            <p className="mute" style={{ margin: 0 }}>{pastYears.length ? `Entered for ${pastYears.join(", ")}.` : "Nothing entered yet. The year-over-year chart only shows sales made in the app."}</p>
          </Section>

          <Section id="data" title="Data & backups" text="Download your records as spreadsheets (CSV, opens in Excel or Google Sheets). Your database is kept safe online; these are extra copies.">
            <div className="set-downloads">
              {([["sales", "Sales & invoices"], ["expenses", "Expenses & supplier invoices"], ["customers", "Customers"], ["inventory", "Inventory & stock"], ["activity", "Activity log"]] as const).map(([k, l]) => (
                <a key={k} className="set-dl" href={`/export/${k}`} download><span>⇩</span>{l}</a>
              ))}
            </div>
            {counts && (
              <div className="danger-zone set-danger">
                <h3>Clear sample data before going live</h3>
                <p>This store currently holds {num(counts[0].length)} sales, {num(counts[1].length)} customers, {num(counts[2].length)} expenses and {num(products.length)} products. The app was set up with made-up examples, which will distort your reports.</p>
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
          </Section>
        </div>
      </div>
    </>
  );
}
