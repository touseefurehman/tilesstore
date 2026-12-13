import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { ACTIVITY_KINDS } from "@/lib/activity";
import { filterActivity, flat, paginate, rangeLabel } from "@/lib/filters";
import { Filters } from "@/components/Filters";
import { Pager } from "@/components/Pager";
import { num } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const p = flat(await searchParams);
  const store = getStore();
  const [, all, staff] = await Promise.all([store.getSettings(), store.listActivity(20000), store.listStaff()]); // settings first: dates follow the store's time zone
  const list = filterActivity(all, p);
  const { rows, page, pages } = paginate(list, p);

  const names = new Map<string, string>([[process.env.ADMIN_USERNAME ?? "", "Admin"], ...staff.map((m): [string, string] => [m.username, m.name])]);
  const people = [...new Set(all.map((a) => a.actor).filter(Boolean))].sort();
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });

  const now = Date.now(), dayMs = 86_400_000;
  const since = (ms: number) => all.filter((a) => now - +new Date(a.at) < ms);
  const today = all.filter((a) => new Date(a.at).toDateString() === new Date().toDateString());
  const failed = since(7 * dayMs).filter((a) => a.kind === "security" && a.action !== "Signed in" && a.action !== "Signed out");

  const plural2 = (n: number, w: string) => `${num(n)} ${w}${n === 1 ? "" : "s"}`;
  let lastDay = "";
  return (
    <>
      <p><Link href="/settings#activity" style={{ color: "var(--mute)" }}>← Settings</Link></p>
      <h1>Activity log</h1>
      <p className="sub">{rangeLabel(p)} · {num(list.length)} entr{list.length === 1 ? "y" : "ies"}. Who did what, and when. Entries can&apos;t be edited or deleted.</p>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="l">Today</div><div className="v">{num(today.length)}</div><div className="d">{plural2(today.filter((a) => a.kind === "sale").length, "sale")} recorded</div></div>
        <div className="card kpi"><div className="l">Sign-ins today</div><div className="v">{num(today.filter((a) => a.action === "Signed in").length)}</div><div className="d">{new Set(today.filter((a) => a.action === "Signed in").map((a) => a.actor)).size} different people</div></div>
        <div className="card kpi"><div className="l">Failed sign-ins (7 days)</div><div className="v" style={{ color: failed.length ? "var(--bad)" : undefined }}>{num(failed.length)}</div><div className="d">{failed.length ? "Check below if these were not you" : "All good"}</div></div>
        <div className="card kpi"><div className="l">Changes (30 days)</div><div className="v">{num(since(30 * dayMs).filter((a) => a.kind !== "sale" && a.kind !== "security").length)}</div><div className="d">Products, stock, settings, staff…</div></div>
      </div>

      <Filters action="/settings/activity" params={p} exportKind="activity" fields={[
        { type: "search", name: "q", label: "Search, e.g. an invoice number or product" },
        { type: "range" },
        { type: "select", name: "kind", label: "Type", any: "Everything", options: Object.entries(ACTIVITY_KINDS) },
        { type: "select", name: "who", label: "Person", any: "Everyone", options: people.map((u) => [u, names.get(u) ? `${names.get(u)} (${u})` : u]) },
        { type: "select", name: "sort", label: "Order", options: [["new", "Newest first"], ["old", "Oldest first"]] },
      ]} />

      <div className="card table-card">
        <table className="act-table">
          <thead><tr><th style={{ width: 90 }}>Time</th><th style={{ width: 170 }}>Person</th><th>Activity</th><th style={{ width: 70 }} /></tr></thead>
          <tbody>
            {rows.map((a) => {
              const d = day(a.at), head = d !== lastDay;
              lastDay = d;
              return [
                head && <tr key={`d${a.id}`} className="act-day"><td colSpan={4}>{d}</td></tr>,
                <tr key={a.id}>
                  <td className="mute" style={{ whiteSpace: "nowrap" }}>{time(a.at)}</td>
                  <td>
                    <span className="act-who">
                      <span className="act-av">{(names.get(a.actor) ?? a.actor ?? "?").slice(0, 1).toUpperCase() || "?"}</span>
                      <span><b>{names.get(a.actor) ?? (a.actor || "Unknown")}</b><small>{a.role ? a.role : a.kind === "security" ? "not signed in" : ""}</small></span>
                    </span>
                  </td>
                  <td>
                    <span className={`act-kind k-${a.kind}`}>{ACTIVITY_KINDS[a.kind] ?? a.kind}</span> <b>{a.action}</b>
                    {a.detail && <div className="act-detail">{a.detail}</div>}
                    {a.ip && a.kind === "security" && <div className="act-detail mute">IP {a.ip}</div>}
                  </td>
                  <td className="r">{a.link && <Link className="btn ghost sm" href={a.link} prefetch={false}>Open</Link>}</td>
                </tr>,
              ];
            })}
            {!rows.length && <tr><td colSpan={4} className="empty">{all.length ? "Nothing matches these filters." : "Nothing recorded yet. Sales, changes and sign-ins appear here from now on."}</td></tr>}
          </tbody>
        </table>
        <Pager path="/settings/activity" params={p} page={page} pages={pages} total={list.length} />
      </div>
    </>
  );
}
