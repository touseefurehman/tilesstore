"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { checkout } from "@/app/actions";
import { CustomerPicker, NO_CUSTOMER, type CustomerOption, type PickedCustomer } from "@/components/CustomerPicker";
import { money } from "@/lib/format";
import { TAX_RATE, type Product } from "@/lib/types";

type Phase = "idle" | "sending" | "waiting" | "approved" | "declined";

export function POS({ products, customers, initial }: { products: Product[]; customers: CustomerOption[]; initial?: CustomerOption }) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [customer, setCustomer] = useState<PickedCustomer>(initial ?? NO_CUSTOMER);
  const [phase, setPhase] = useState<Phase>("idle");
  const [decline, setDecline] = useState(false);
  const [err, setErr] = useState("");

  const cats = ["All", ...Array.from(new Set(products.map((p) => p.category)))];
  const shown = products.filter((p) => (cat === "All" || p.category === cat) && (p.name + p.sku).toLowerCase().includes(q.toLowerCase()));
  const lines = useMemo(() => Object.entries(cart).filter(([, n]) => n > 0).map(([id, qty]) => ({ p: products.find((x) => x.id === +id)!, qty })), [cart, products]);
  const subtotal = lines.reduce((a, l) => a + l.qty * l.p.priceCents, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  const total = subtotal + tax;

  const set = (p: Product, qty: number) => setCart((c) => ({ ...c, [p.id]: Math.max(0, Math.min(p.stock, Math.floor(qty) || 0)) }));
  const add = (p: Product) => set(p, (cart[p.id] ?? 0) + 1);

  async function charge() {
    setErr(""); setPhase("sending");
    await sleep(900);                 // → POST to Clover (simulated)
    setPhase("waiting");
    await sleep(2600);                // customer taps / inserts card
    if (decline) { setPhase("declined"); return; }
    setPhase("approved");
    try {
      const res = await checkout({ customerId: customer.id, customer: customer.name, customerPhone: customer.phone, paymentRef: "CLV-" + Math.floor(Math.random() * 9e6 + 1e6), lines: lines.map((l) => ({ productId: l.p.id, qty: l.qty })) });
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
              {cart[p.id] ? <span className="badge b-ok" style={{ float: "right" }}>×{cart[p.id]}</span> : null}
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
                  <tr key={l.p.id}>
                    <td>{l.p.name}<br /><small style={{ color: "var(--mute)" }}>{money(l.p.priceCents)} / {l.p.unit}</small></td>
                    <td><input className="qty" type="number" min={0} max={l.p.stock} value={l.qty} onChange={(e) => set(l.p, +e.target.value)} /></td>
                    <td className="r">{money(l.qty * l.p.priceCents)}</td>
                  </tr>
                ))}
                {!lines.length && <tr><td style={{ color: "var(--mute)" }}>Tap products on the left to add them.</td></tr>}
              </tbody>
            </table>
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "12px 0" }} />
            <div className="row between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            <div className="row between"><span>Sales tax ({(TAX_RATE * 100).toFixed(0)}%)</span><span>{money(tax)}</span></div>
            <div className="row between" style={{ marginTop: 6 }}><b>Total</b><span className="total">{money(total)}</span></div>
            {phase === "declined" && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>Card declined — nothing was recorded. Try again.</p>}
            {err && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>{err}</p>}
            <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={!lines.length} onClick={charge}>Charge {money(total)} on Clover</button>
            <div className="row between" style={{ marginTop: 10 }}>
              <label style={{ margin: 0 }}><input type="checkbox" style={{ width: "auto", marginRight: 6 }} checked={decline} onChange={(e) => setDecline(e.target.checked)} />Demo: simulate decline</label>
              <button className="btn ghost sm" onClick={() => { setCart({}); setCustomer(NO_CUSTOMER); }}>Clear</button>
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
