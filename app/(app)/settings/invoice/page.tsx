import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { ThemeEditor } from "./ThemeEditor";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const s = await getStore().getSettings();
  const biz = { businessName: s.businessName, legalName: s.legalName, website: s.website, address: s.address, phone: s.phone, email: s.email, taxNumber: s.taxNumber, returnPolicy: s.returnPolicy, invoiceNote: s.invoiceNote };
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1>Invoice colours</h1>
          <p className="sub">Pick a ready-made look or set the colour of each part of the invoice. The preview shows exactly how it prints.</p>
        </div>
        <Link className="btn ghost sm" href="/settings">← Settings</Link>
      </div>
      <ThemeEditor initial={s.invoiceTheme} biz={biz} taxes={s.taxes} />
    </>
  );
}
