"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { checkout } from "@/app/actions";
import { CustomerPicker, NO_CUSTOMER, type CustomerOption, type PickedCustomer } from "@/components/CustomerPicker";
import { Keypad } from "@/components/Keypad";
import { discounted, type Discount } from "@/lib/discount";
import { money } from "@/lib/format";
import { TAX_RATE, type Product } from "@/lib/types";

type Line = { qty: number; discount?: Discount };
type Mode = "qty" | Discount["kind"];
/** What the number pad is editing. `fresh`: the next digit replaces the value instead of adding to it. */
type Pad = { id: number; mode: Mode; text: string; fresh: boolean; typed: boolean; note: string };
const MODES: [Mode, string][] = [["qty", "Quantity"], ["pct", "% off"], ["amt", "$ off each"]];

type Phase = "idle" | "sending" | "waiting" | "approved" | "declined";

export function POS({ products, customers, initial }: { products: Product[]; customers: CustomerOption[]; initial?: CustomerOption }) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<number, Line>>({});
  const [pad, setPad] = useState<Pad | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [customer, setCustomer] = useState<PickedCustomer>(initial ?? NO_CUSTOMER);
  const [phase, setPhase] = useState<Phase>("idle");
  const [decline, setDecline] = useState(false);
  const [err, setErr] = useState("");

  const cats = ["All", ...Array.from(new Set(products.map((p) => p.category)))];
  const shown = products.filter((p) => (cat === "All" || p.category === cat) && (p.name + p.sku).toLowerCase().includes(q.toLowerCase()));
  const lines = useMemo(() => Object.entries(cart).map(([id, l]) => { const p = products.find((x) => x.id === +id)!; return { p, ...l, unit: discounted(p.priceCents, l.discount) }; }), [cart, products]);
  const subtotal = lines.reduce((a, l) => a + l.qty * l.unit, 0);
  const saved = lines.reduce((a, l) => a + l.qty * (l.p.priceCents - l.unit), 0);
  const editing = pad && lines.find((l) => l.p.id === pad.id);
  const tax = Math.round(subtotal * TAX_RATE);
  const total = subtotal + tax;

  const update = (id: number, change: Partial<Line>) => setCart((c) => ({ ...c, [id]: { ...c[id], ...change } }));
  const remove = (id: number) => { setCart(({ [id]: _, ...rest }) => rest); setPad((x) => (x?.id === id ? null : x)); };
  // a line is kept at quantity 0 while it is being edited, then dropped
  const dropEmpty = (keep?: number) => setCart((c) => Object.fromEntries(Object.entries(c).filter(([id, l]) => l.qty > 0 || +id === keep)));
  function openPad(id: number, mode: Mode, line: Line) {
    dropEmpty(id);
    const d = line.discount;
    const text = mode === "qty" ? String(line.qty) : d?.kind !== mode ? "" : mode === "amt" ? (d.value / 100).toFixed(2) : String(d.value);
    setPad({ id, mode, text, fresh: true, typed: false, note: "" });
  }
  function closePad() { dropEmpty(); setPad(null); }
  function add(p: Product) {
    const line = { ...cart[p.id], qty: Math.min(p.stock, (cart[p.id]?.qty ?? 0) + 1) };
    update(p.id, line);
    openPad(p.id, "qty", line);
  }
  function press(key: string) {
    if (!pad || !editing) return;
    if (key === "OK") return closePad();
    const { p } = editing;
    let text = pad.fresh && key !== "⌫" ? "" : pad.text;
    if (key === "⌫") text = text.slice(0, -1);
    else if (key === "C") text = "";
    else if (key === ".") { if (pad.mode === "qty" || text.includes(".")) return; text = (text || "0") + "."; }
    else text = (text + key).replace(/^0+(?=\d)/, "");
    if (/\.\d{3}/.test(text)) return;
    const max = pad.mode === "qty" ? p.stock : pad.mode === "pct" ? 100 : p.priceCents / 100;
    let note = "";
    if (Number(text) > max) {
      text = pad.mode === "amt" ? max.toFixed(2) : String(max);
      note = pad.mode === "qty" ? `Only ${max} in stock` : pad.mode === "pct" ? "100% is the most" : `The price is ${money(p.priceCents)}`;
    }
    const n = Number(text) || 0;
    if (pad.mode === "qty") update(p.id, { qty: n });
    else update(p.id, { discount: n ? { kind: pad.mode, value: pad.mode === "amt" ? Math.round(n * 100) : n } : undefined });
    setPad({ ...pad, text, note, fresh: false, typed: true });
  }

  async function charge() {
    closePad(); setErr(""); setPhase("sending");
    await sleep(900);                 // → POST to Clover (simulated)
    setPhase("waiting");
    await sleep(2600);                // customer taps / inserts card
    if (decline) { setPhase("declined"); return; }
    setPhase("approved");
    try {
      const res = await checkout({ customerId: customer.id, customer: customer.name, customerPhone: customer.phone, paymentRef: "CLV-" + Math.floor(Math.random() * 9e6 + 1e6), lines: lines.filter((l) => l.qty > 0).map((l) => ({ productId: l.p.id, qty: l.qty, discount: l.discount })) });
      await sleep(900);
      router.push(`/invoices/${res.id}`);
    } catch (e) {
      setPhase("idle"); setErr((e as Error).message);
    }
  }

  return (
    <div className="pos">
      <div>
        <div className="row wrap">
          <input style={{ maxWidth: 260 }} placeholder="Search tile, SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select style={{ maxWidth: 200 }} value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="prods">
          {shown.map((p) => (
            <button key={p.id} className={`prod ${p.stock <= p.minStock ? "low" : ""}`} disabled={p.stock <= 0} onClick={() => add(p)}>
              <b>{p.name}</b>
              <small>{money(p.priceCents)} / {p.unit}</small><br />
              <small>{p.stock} in stock{p.stock <= p.minStock ? " ⚠ low" : ""}</small>
              {cart[p.id] ? <span className="badge b-ok" style={{ float: "right" }}>×{cart[p.id].qty}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="card cart">
        {phase === "idle" || phase === "declined" ? (
          <>
            <h2>Current sale</h2>
            <CustomerPicker customers={customers} value={customer} onChange={setCustomer} />
            <table style={{ marginTop: 10 }}>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.p.id} className={pad?.id === l.p.id ? "on" : ""}>
                    <td>
                      {l.p.name}<br />
                      <small style={{ color: "var(--mute)" }}>{l.unit < l.p.priceCents && <><s>{money(l.p.priceCents)}</s> </>}{money(l.unit)} / {l.p.unit}</small><br />
                      <button type="button" className="link" onClick={() => openPad(l.p.id, l.discount?.kind ?? "pct", l)}>{!l.discount ? "Add discount" : l.discount.kind === "pct" ? `${l.discount.value}% off` : `${money(l.discount.value)} off each`}</button>
                    </td>
                    <td><button type="button" className={`cell ${pad?.id === l.p.id && pad.mode === "qty" ? "on" : ""}`} aria-label={`Quantity of ${l.p.name}: ${l.qty}`} onClick={() => openPad(l.p.id, "qty", l)}>{l.qty}</button></td>
                    <td className="r">{money(l.qty * l.unit)}</td>
                    <td className="r"><button type="button" className="btn ghost sm" aria-label={`Remove ${l.p.name}`} onClick={() => remove(l.p.id)}>✕</button></td>
                  </tr>
                ))}
                {!lines.length && <tr><td style={{ color: "var(--mute)" }}>Tap products on the left to add them.</td></tr>}
              </tbody>
            </table>
            {pad && editing && (
              <div className="pad">
                <div className="row between"><b>{editing.p.name}</b><span className="pad-value">{pad.mode === "amt" && "$"}{pad.text || "0"}{pad.mode === "pct" && "%"}</span></div>
                {pad.note && <small role="status" style={{ color: "var(--bad)" }}>{pad.note}</small>}
                <div className="tabs" role="group" aria-label="What to change">
                  {MODES.map(([m, label]) => <button key={m} type="button" aria-pressed={m === pad.mode} className={m === pad.mode ? "on" : ""} onClick={() => openPad(pad.id, m, editing)}>{label}</button>)}
                </div>
                <Keypad onKey={press} decimal={pad.mode !== "qty"} typed={pad.typed} />
              </div>
            )}
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "12px 0" }} />
            {saved > 0 && <div className="row between" style={{ color: "var(--ok)" }}><span>Discount</span><span>−{money(saved)}</span></div>}
            <div className="row between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            <div className="row between"><span>Sales tax ({(TAX_RATE * 100).toFixed(0)}%)</span><span>{money(tax)}</span></div>
            <div className="row between" style={{ marginTop: 6 }}><b>Total</b><span className="total">{money(total)}</span></div>
            {phase === "declined" && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>Card declined — nothing was recorded. Try again.</p>}
            {err && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>{err}</p>}
            <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={!lines.some((l) => l.qty > 0)} onClick={charge}>Charge {money(total)} on Clover</button>
            <div className="row between" style={{ marginTop: 10 }}>
              <label style={{ margin: 0 }}><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={decline} onChange={(e) => setDecline(e.target.checked)} />Demo: simulate decline</label>
              <button className="btn ghost sm" onClick={() => { setCart({}); setPad(null); setCustomer(NO_CUSTOMER); }}>Clear</button>
            </div>
          </>
        ) : (
          <div className="terminal">
            <div style={{ opacity: 0.6, fontSize: 12 }}>CLOVER FLEX · DEMO</div>
            <div className="big">{money(total)}</div>
            {phase === "sending" && <><div className="spin" />Sending sale to reader…</>}
            {phase === "waiting" && <><div className="spin" />Waiting for customer to tap / insert card…</>}
            {phase === "approved" && <><div className="big">✔ APPROVED</div>Recording sale, deducting stock, creating invoice…</>}
          </div>
        )}
        <p className="note" style={{ marginTop: 14 }}>
          <b>Demo:</b> the terminal is simulated. In the real build the app calls Clover&apos;s REST/Pay Display API and only deducts stock when Clover reports the payment as <i>approved</i>.
        </p>
      </div>
    </div>
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
