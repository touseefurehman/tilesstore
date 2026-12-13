"use client";
import { useActionState, useEffect, useState } from "react";
import { renameCategory, type FormState } from "@/app/actions";

export type NavGroup = { title: string; items: { id: string; label: string; hint?: string }[] };

/** The settings menu: highlights the section on screen and filters as you type. */
export function SettingsNav({ groups }: { groups: NavGroup[] }) {
  const [active, setActive] = useState(groups[0]?.items[0]?.id ?? "");
  const [q, setQ] = useState("");
  useEffect(() => {
    const els = groups.flatMap((g) => g.items.map((i) => document.getElementById(i.id))).filter((e): e is HTMLElement => !!e);
    const seen = new Map<string, number>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
      const best = [...seen].filter(([, r]) => r > 0).sort((a, b) => els.findIndex((x) => x.id === a[0]) - els.findIndex((x) => x.id === b[0]))[0];
      if (best) setActive(best[0]);
    }, { rootMargin: "-10% 0px -55% 0px", threshold: [0, 0.01, 0.5] });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [groups]);
  const match = (i: { label: string; hint?: string }) => !q || `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(q.toLowerCase());
  return (
    <nav className="set-nav" aria-label="Settings sections">
      <input type="search" className="set-search" placeholder="Search settings…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search settings" />
      {groups.map((g) => {
        const items = g.items.filter(match);
        if (!items.length) return null;
        return (
          <div key={g.title} className="set-group">
            <div className="set-group-t">{g.title}</div>
            {items.map((i) => <a key={i.id} href={`#${i.id}`} className={active === i.id ? "on" : ""} aria-current={active === i.id ? "true" : undefined} onClick={() => setActive(i.id)}>{i.label}</a>)}
          </div>
        );
      })}
      {groups.every((g) => !g.items.some(match)) && <p className="hint" style={{ padding: "4px 10px" }}>Nothing matches “{q}”.</p>}
    </nav>
  );
}

/** An on/off switch row that posts "1" when on. */
export function Switch({ name, title, text, defaultChecked }: { name: string; title: string; text: string; defaultChecked: boolean }) {
  return (
    <label className="set-switch">
      <span><b>{title}</b><small>{text}</small></span>
      <input type="checkbox" role="switch" name={name} value="1" defaultChecked={defaultChecked} />
    </label>
  );
}

/** One category in Settings → Categories: rename it, or type another category's name to merge into it. */
export function CategoryRow({ name, total, active, all }: { name: string; total: number; active: number; all: string[] }) {
  const [state, run, pending] = useActionState(renameCategory, {} as FormState);
  const [to, setTo] = useState(name);
  const merge = to.trim() !== name && all.includes(to.trim());
  return (
    <tr>
      <td><b>{name}</b>{active === 0 && <span className="badge b-mute" style={{ marginLeft: 8 }}>hidden on sales page</span>}</td>
      <td className="r">{active}{total !== active && <span className="mute"> / {total}</span>}</td>
      <td>
        <form action={run} className="row" onSubmit={(e) => { if (merge && !confirm(`Move all ${total} products from “${name}” into “${to.trim()}”? “${name}” will disappear.`)) e.preventDefault(); }}>
          <input type="hidden" name="from" value={name} />
          <input name="to" list="set-cats" value={to} onChange={(e) => setTo(e.target.value)} maxLength={80} aria-label={`New name for ${name}`} style={{ minWidth: 0 }} />
          <button className="btn ghost sm" disabled={pending || !to.trim() || to.trim() === name}>{pending ? "…" : merge ? "Merge" : "Rename"}</button>
        </form>
        {state.error && <small style={{ color: "var(--bad)" }}>{state.error}</small>}
        {state.ok && <small style={{ color: "var(--ok)" }}>{state.ok}</small>}
      </td>
    </tr>
  );
}
