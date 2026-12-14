import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getPastRevenue } from "@/lib/pastRevenue";
import { PastRevenueEditor } from "./PastRevenueEditor";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const past = await getPastRevenue();
  const now = new Date();
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <h1>Past monthly revenue</h1>
          <p className="sub">Enter your revenue for each month before you started using this app, so the year-over-year chart on Reports shows your earlier years.</p>
        </div>
        <Link className="btn ghost sm" href="/settings#data">← Settings</Link>
      </div>
      <PastRevenueEditor initial={past} year={now.getFullYear()} month={now.getMonth()} />
    </>
  );
}
