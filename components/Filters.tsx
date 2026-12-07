"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RANGES, type Params } from "@/lib/filters";

export type Field =
  | { type: "search"; name: string; label: string }
  | { type: "money"; name: string; label: string }
  | { type: "range" }
  | { type: "select"; name: string; label: string; any?: string; options: [string | number, string][] };

type Props = { action: string; params: Params; fields: Field[]; /** kept when filters change or are cleared */ keep?: string[]; exportKind?: string };

/** Filter bar. Filters live in the URL, so a filtered view can be bookmarked and survives going back. */
export function Filters(props: Props) {
  return <Bar key={JSON.stringify(props.params)} {...props} />;
}

function Bar({ action, params, fields, keep = [], exportKind }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [range, setRange] = useState(params.range ?? "");
  const names = fields.flatMap((f) => (f.type === "range" ? ["range"] : [f.name]));
  const count = names.filter((n) => params[n] && n !== "sort").length;
  const kept = keep.filter((k) => params[k]);
  const url = (u: URLSearchParams, path: string) => (u.size ? `${path}?${u}` : path);

  function apply(form: HTMLFormElement) {
    const u = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === "string" && v.trim()) u.set(k, v.trim());
    start(() => router.push(url(u, action), { scroll: false }));
  }
  function changed(e: React.ChangeEvent<HTMLFormElement>) {
    const el = e.target as unknown as HTMLInputElement | HTMLSelectElement;
    if (el.name === "range") { setRange(el.value); if (el.value === "custom") return; }
    // wait for both dates; text and money boxes apply on Enter or the Apply button
    if (el.name === "from" || el.name === "to") { if (!e.currentTarget.from.value || !e.currentTarget.to.value) return; }
    else if (el.tagName !== "SELECT") return;
    apply(e.currentTarget);
  }

  return (
    <form className="card filters noprint" method="get" action={action} onChange={changed} onSubmit={(e) => { e.preventDefault(); apply(e.currentTarget); }} aria-busy={pending}>
      {kept.map((k) => <input key={k} type="hidden" name={k} value={params[k]} />)}
      {fields.map((f) => f.type === "range" ? (
        <div key="range" className={range === "custom" ? "filter wide" : "filter"}>
          <label htmlFor="f-range">Date</label>
          <div className="row">
            <select id="f-range" name="range" defaultValue={range}><option value="">All time</option>{RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {range === "custom" && <>
              <input type="date" name="from" aria-label="From date" defaultValue={params.from} />
              <input type="date" name="to" aria-label="To date" defaultValue={params.to} />
            </>}
          </div>
        </div>
      ) : (
        <div key={f.name} className={f.type === "search" ? "filter wide" : "filter"}>
          <label htmlFor={`f-${f.name}`}>{f.type === "search" ? "Search" : f.label}</label>
          {f.type === "select"
            ? <select id={`f-${f.name}`} name={f.name} defaultValue={params[f.name] ?? ""}>{f.any !== undefined && <option value="">{f.any}</option>}{f.options.map(([v, l]) => <option key={v} value={f.any === undefined && v === f.options[0][0] ? "" : v}>{l}</option>)}</select>
            : f.type === "money"
              ? <input id={`f-${f.name}`} name={f.name} type="number" min={0} step="0.01" placeholder="$" defaultValue={params[f.name]} />
              : <input id={`f-${f.name}`} name={f.name} type="search" placeholder={f.label} defaultValue={params[f.name]} />}
        </div>
      ))}
      <div className="filter-actions">
        <button className="btn sm" disabled={pending}>{pending ? "Loading…" : "Apply"}</button>
        {(count > 0 || params.sort) && <Link className="btn ghost sm" href={url(new URLSearchParams(kept.map((k) => [k, params[k]])), action)}>Clear{count ? ` (${count})` : ""}</Link>}
        {exportKind && <a className="btn ghost sm" href={url(new URLSearchParams(params), `/export/${exportKind}`)}>Export CSV</a>}
      </div>
    </form>
  );
}
