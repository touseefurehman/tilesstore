"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { checkout } from "@/app/actions";
import { CustomerPicker, NO_CUSTOMER, type CustomerOption, type PickedCustomer } from "@/components/CustomerPicker";
import { cardCall, type CardReply } from "@/components/OpenPayments";
import { Keypad } from "@/components/Keypad";
import { discounted, type Discount } from "@/lib/discount";
import { money } from "@/lib/format";
import { taxLines, type Tax } from "@/lib/tax";
import { roundCash } from "@/lib/settings";
import { PAYMENT_METHODS, type PaymentMethod, type Product } from "@/lib/types";

/** A payment in progress on the card machine. */
type Card = { id: string; phase: "waiting" | "cancelling" | "unknown"; note: string };
type Line = { qty: number; discount?: Discount; free?: number }; // free: how many of qty are given away
type Mode = "qty" | Discount["kind"] | "free";
/** What the number pad is editing. `fresh`: the next digit replaces the value instead of adding to it. */
type Pad = { id: number; mode: Mode; text: string; fresh: boolean; typed: boolean; note: string };
const MODES: [Mode, string][] = [["qty", "Quantity"], ["pct", "% off"], ["price", "Set price"], ["free", "Free"]];
const ALL = "All";

/** What a cashier may do (Settings → Checkout). null for the admin: no limits. */
export type CashierLimits = { maxPct: number; free: boolean } | null;

export function POS({ products, customers, taxes, machine, initial, rounding, limits }: { machine: boolean; taxes: Tax[]; products: Product[]; customers: CustomerOption[]; initial?: CustomerOption; rounding: boolean; limits: CashierLimits }) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<number, Line>>({});
  const [pad, setPad] = useState<Pad | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(ALL);
  const [sub, setSub] = useState(ALL);
  const [signOff, setSignOff] = useState("");
  const [customer, setCustomer] = useState<PickedCustomer>(initial ?? NO_CUSTOMER);
  const [pay, setPay] = useState<PaymentMethod>("card");
  const [payRef, setPayRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false); // card taken by hand because the machine link is down
  const [card, setCard] = useState<Card | null>(null);
  const onMachine = machine && pay === "card" && !manual;
  const [err, setErr] = useState("");

  const cats = [ALL, ...Array.from(new Set(products.map((p) => p.category))).sort()];
  const subs = cat === ALL ? [] : Array.from(new Set(products.filter((p) => p.category === cat && p.subcategory).map((p) => p.subcategory))).sort();
  const shown = products.filter((p) => (cat === ALL || p.category === cat) && (sub === ALL || p.subcategory === sub) && `${p.name} ${p.sku} ${p.subcategory}`.toLowerCase().includes(q.toLowerCase()));
  const pickCat = (c: string) => { setCat(c); setSub(ALL); };
  const lines = useMemo(() => Object.entries(cart).map(([id, l]) => { const p = products.find((x) => x.id === +id)!; const free = Math.min(l.free ?? 0, l.qty); return { p, ...l, free, paid: l.qty - free, unit: discounted(p.priceCents, l.discount) }; }), [cart, products]);
  const subtotal = lines.reduce((a, l) => a + l.paid * l.unit, 0);
  const saved = lines.reduce((a, l) => a + l.paid * (l.p.priceCents - l.unit) + l.free * l.p.priceCents, 0);
  const changed = lines.some((l) => (l.paid > 0 && l.unit !== l.p.priceCents) || l.free > 0);
  const needCustomer = pay === "account" && !customer.id && !customer.name.trim();
  const editing = pad && lines.find((l) => l.p.id === pad.id);
  const taxed = taxLines(subtotal, taxes);
  const total = subtotal + taxed.reduce((a, t) => a + t.cents, 0);
  const due = pay === "cash" && rounding ? roundCash(total) : total; // Canada: cash rounded to 5 cents
  const modes = limits && !limits.free ? MODES.filter(([m]) => m !== "free") : MODES;
  const overLimit = limits ? lines.filter((l) => l.paid > 0 && l.p.priceCents > 0 && ((l.p.priceCents - l.unit) / l.p.priceCents) * 100 > limits.maxPct + 0.001) : [];

  const update = (id: number, change: Partial<Line>) => setCart((c) => ({ ...c, [id]: { ...c[id], ...change } }));
  const remove = (id: number) => { setCart(({ [id]: _, ...rest }) => rest); setPad((x) => (x?.id === id ? null : x)); };
  // a line is kept at quantity 0 while it is being edited, then dropped
  const dropEmpty = (keep?: number) => setCart((c) => Object.fromEntries(Object.entries(c).filter(([id, l]) => l.qty > 0 || +id === keep)));
  function openPad(id: number, mode: Mode, line: Line) {
    dropEmpty(id);
    const d = line.discount;
    const text = mode === "qty" ? String(line.qty) : mode === "free" ? String(line.free ?? 0) : d?.kind !== mode ? "" : mode === "price" ? (d.value / 100).toFixed(2) : String(d.value);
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
    else if (key === ".") { if (pad.mode === "qty" || pad.mode === "free" || text.includes(".")) return; text = (text || "0") + "."; }
    else text = (text + key).replace(/^0+(?=\d)/, "");
    if (/\.\d{3}/.test(text)) return;
    const max = pad.mode === "qty" ? p.stock : pad.mode === "free" ? editing.qty : pad.mode === "pct" ? 100 : 99999;
    let note = "";
    if (Number(text) > max) {
      text = pad.mode === "price" ? max.toFixed(2) : String(max);
      note = pad.mode === "qty" ? `Only ${max} in stock` : pad.mode === "free" ? `Only ${max} in this sale: raise the quantity first` : pad.mode === "pct" ? "100% is the most" : "That price is too high";
    }
    const n = Number(text) || 0;
    // fewer units can't leave more of them free
    if (pad.mode === "qty") update(p.id, { qty: n, free: Math.min(editing.free, n) || undefined });
    else if (pad.mode === "free") update(p.id, { free: n || undefined });
    else if (pad.mode === "pct") update(p.id, { discount: n ? { kind: "pct", value: n } : undefined });
    // an empty price means "back to the normal price"
    else update(p.id, { discount: text === "" ? undefined : { kind: "price", value: Math.round(n * 100) } });
    setPad({ ...pad, text, note, fresh: false, typed: true });
  }

  const cartInput = () => ({ customerId: customer.id, customer: customer.name, customerPhone: customer.phone, discountBy: changed ? signOff.trim() : "", lines: lines.filter((l) => l.qty > 0).map((l) => ({ productId: l.p.id, qty: l.qty, discount: l.discount, free: l.free })) });

  function cardAnswer(id: string, r: CardReply) {
    if (r.status === "done") { router.refresh(); return router.push(`/invoices/${r.saleId}`); } // saved by an API route, which can't clear the browser's page cache
    if (r.status === "failed") { setCard(null); setBusy(false); setErr(r.note ?? "The payment did not go through."); return; }
    setCard({ id, phase: "unknown", note: r.note ?? "" });
  }
  async function chargeMachine() {
    closePad(); setErr(""); setBusy(true);
    let id = "";
    try {
      const r = await fetch("/api/card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...cartInput(), expectedCents: total }), redirect: "error" });
      const body = await r.json();
      if (!body.id) throw new Error(body.error);
      id = body.id;
    } catch (e) {
      setErr((e as Error).message || "No reply from the server. Nothing was charged."); setBusy(false);
      return;
    }
    setCard({ id, phase: "waiting", note: "" });
    cardAnswer(id, await cardCall(id, "pay"));
  }
  async function askAgain(op: "check" | "dismiss") {
    if (!card) return;
    if (op === "dismiss" && !window.confirm("Only continue if the machine shows this payment was NOT approved.\n\nMark it as not charged?")) return;
    setCard({ ...card, phase: "waiting", note: "Checking with Clover…" });
    cardAnswer(card.id, await cardCall(card.id, op));
  }
  function cancelCard() {
    if (!card) return;
    setCard({ ...card, phase: "cancelling" });
    // the machine's answer comes back through the payment request; if it can't be stopped, let the cashier try again
    fetch(`/api/card/${card.id}/cancel`, { method: "POST" }).catch(() => null).finally(() => setTimeout(() => setCard((c) => (c?.phase === "cancelling" ? { ...c, phase: "waiting" } : c)), 8000));
  }

  async function complete() {
    if (onMachine) return chargeMachine();
    closePad(); setErr(""); setBusy(true);
    try {
      const res = await checkout({ ...cartInput(), paymentMethod: pay, paymentRef: pay === "cash" || pay === "account" ? "" : payRef });
      if (res.id) return router.push(`/invoices/${res.id}`); // stays busy until the invoice opens, so it can't be pressed twice
      setErr(res.error ?? "The sale was not saved.");
    } catch {
      setErr("No reply from the server. Check Sales & invoices before trying again, in case it was saved.");
    }
    setBusy(false);
  }

  return (
    <div className="pos">
      <div>
        <div className="row wrap">
          <input style={{ maxWidth: 320 }} placeholder="Search tile, SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="chips" role="group" aria-label="Category">
          {cats.map((c) => <button key={c} type="button" aria-pressed={c === cat} className={c === cat ? "on" : ""} onClick={() => pickCat(c)}>{c}</button>)}
        </div>
        {subs.length > 0 && (
          <div className="chips sub" role="group" aria-label={`${cat} type`}>
            {[ALL, ...subs].map((c) => <button key={c} type="button" aria-pressed={c === sub} className={c === sub ? "on" : ""} onClick={() => setSub(c)}>{c === ALL ? `All ${cat.toLowerCase()}` : c}</button>)}
          </div>
        )}
        <div className="prods">
          {shown.map((p) => (
            <button key={p.id} className={`prod ${p.stock <= p.minStock ? "low" : ""}`} disabled={busy || p.stock <= 0} onClick={() => add(p)}>
              <b>{p.name}</b>
              {p.subcategory && <small className="tag">{p.subcategory}</small>}
              <small>{money(p.priceCents)} / {p.unit}</small><br />
              <small>{p.stock} in stock{p.stock <= p.minStock ? " ⚠ low" : ""}</small>
              {cart[p.id] ? <span className="badge b-ok" style={{ float: "right" }}>×{cart[p.id].qty}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="card cart">
        {card && (
          <div className="machine" role="status">
            <div className="total">{money(total)}</div>
            {card.phase === "unknown" ? <>
              <b style={{ color: "var(--bad)" }}>Payment not confirmed</b>
              <p>{card.note}</p>
              <button type="button" className="btn big" onClick={() => askAgain("check")}>Check again</button>
              <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => askAgain("dismiss")}>Not charged</button>
            </> : <>
              <b>{card.phase === "cancelling" ? "Cancelling…" : card.note || "Waiting for the customer"}</b>
              {!card.note && <p>Ask the customer to tap, insert or swipe on the card machine.</p>}
              {!card.note && <button type="button" className="btn ghost" disabled={card.phase === "cancelling"} onClick={cancelCard}>Cancel payment</button>}
            </>}
          </div>
        )}
        <fieldset disabled={busy} hidden={!!card}>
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
                      <button type="button" className="link" onClick={() => openPad(l.p.id, l.discount?.kind ?? "pct", l)}>{!l.discount ? "Discount / change price" : l.discount.kind === "pct" ? `${l.discount.value}% off` : `Price set to ${money(l.discount.value)}`}</button>
                      {" · "}<button type="button" className="link" onClick={() => openPad(l.p.id, "free", l)}>{l.free ? <b className="free-tag">{l.free} free</b> : "Give free"}</button>
                    </td>
                    <td><button type="button" className={`cell ${pad?.id === l.p.id && pad.mode === "qty" ? "on" : ""}`} aria-label={`Quantity of ${l.p.name}: ${l.qty}`} onClick={() => openPad(l.p.id, "qty", l)}>{l.qty}</button></td>
                    <td className="r">{money(l.paid * l.unit)}</td>
                    <td className="r"><button type="button" className="btn ghost sm" aria-label={`Remove ${l.p.name}`} onClick={() => remove(l.p.id)}>✕</button></td>
                  </tr>
                ))}
                {!lines.length && <tr><td style={{ color: "var(--mute)" }}>Tap products on the left to add them.</td></tr>}
              </tbody>
            </table>
            {pad && editing && (
              <div className="pad">
                <div className="row between"><b>{editing.p.name}</b><span className="pad-value">{pad.mode === "price" && "$"}{pad.text || (pad.mode === "price" ? (editing.p.priceCents / 100).toFixed(2) : "0")}{pad.mode === "pct" && "%"}{pad.mode === "free" && " free"}</span></div>
                {pad.note && <small role="status" style={{ color: "var(--bad)" }}>{pad.note}</small>}
                {limits && limits.maxPct < 100 && (pad.mode === "pct" || pad.mode === "price") && <small className="mute">You can take off up to {limits.maxPct}%. A bigger discount needs the admin.<br /></small>}
                {pad.mode === "price" && <small className="mute">New price per {editing.p.unit} (normally {money(editing.p.priceCents)}). Clear it to go back to the normal price.</small>}
                {pad.mode === "free" && <small className="mute">How many of the {editing.qty} are given free (e.g. buy 10, get 1 free: quantity 11, free 1). They come out of stock but aren&apos;t charged, and the invoice shows them as FREE.</small>}
                <div className="tabs" role="group" aria-label="What to change">
                  {modes.map(([m, label]) => <button key={m} type="button" aria-pressed={m === pad.mode} className={m === pad.mode ? "on" : ""} onClick={() => openPad(pad.id, m, editing)}>{label}</button>)}
                </div>
                <Keypad onKey={press} decimal={pad.mode !== "qty"} typed={pad.typed} />
              </div>
            )}
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "12px 0" }} />
            {saved > 0 && <div className="row between" style={{ color: "var(--ok)" }}><span>Discount</span><span>−{money(saved)}</span></div>}
            {changed && (
              <div className="signoff">
                <label htmlFor="signoff">Discount or free items approved by <b>(required)</b></label>
                <input id="signoff" maxLength={60} placeholder="Name or initials" value={signOff} onChange={(e) => setSignOff(e.target.value)} />
              </div>
            )}
            <div className="row between"><span>Subtotal</span><span>{money(subtotal)}</span></div>
            {taxed.map((t) => <div key={t.name} className="row between"><span>{t.name} ({t.pct}%)</span><span>{money(t.cents)}</span></div>)}
            <div className="row between" style={{ marginTop: 6 }}><b>Total</b><span className="total">{money(total)}</span></div>
            {due !== total && <div className="row between mute" style={{ fontSize: 13 }}><span>Cash rounding (no pennies)</span><span>{due > total ? "+" : "−"}{money(Math.abs(due - total))} · collect <b style={{ color: "var(--ink)" }}>{money(due)}</b></span></div>}
            {overLimit.length > 0 && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>Over your {limits!.maxPct}% discount limit: {overLimit.map((l) => l.p.name).join(", ")}. Lower it or ask the admin.</p>}
            {err && <p className="badge b-bad" style={{ display: "block", marginTop: 10 }}>{err}</p>}
            <label style={{ marginTop: 14 }}>Paid by</label>
            <div className="tabs full" role="group" aria-label="Payment method">
              {Object.entries(PAYMENT_METHODS).map(([k, l]) => <button key={k} type="button" aria-pressed={k === pay} className={k === pay ? "on" : ""} onClick={() => setPay(k as PaymentMethod)}>{l}</button>)}
            </div>
            {machine && pay === "card" && <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />Machine link not working: I charged the card by hand</label>}
            {pay === "account" && <p className="hint" style={{ margin: "8px 0 0" }}>{needCustomer ? "Choose the customer above: open-account sales need a customer." : `Added to ${customer.name}'s open-account invoice, paid later. A new invoice starts after the current one is paid.`}</p>}
            {pay !== "cash" && pay !== "account" && !onMachine && <input style={{ marginTop: 8 }} maxLength={100} aria-label="Payment reference" placeholder={pay === "check" ? "Cheque number (optional)" : "Reference number (optional)"} value={payRef} onChange={(e) => setPayRef(e.target.value)} />}
            <button type="button" className="btn big" disabled={!lines.some((l) => l.qty > 0) || (changed && !signOff.trim()) || needCustomer || overLimit.length > 0} onClick={complete}>{busy ? "Please wait…" : onMachine ? `Charge ${money(total)} on machine` : pay === "account" ? `Put on account · ${money(total)}` : `Complete sale · ${money(due)}`}</button>
            <div className="row between" style={{ marginTop: 10 }}>
              <small style={{ color: "var(--mute)" }}>{onMachine ? "The sale is saved when the card is approved." : pay === "account" ? "No payment taken now." : "Take the payment first."}</small>
              <button type="button" className="btn ghost sm" onClick={() => { setCart({}); setPad(null); setCustomer(NO_CUSTOMER); setPayRef(""); setSignOff(""); }}>Clear</button>
            </div>
          </>
        </fieldset>
      </div>
    </div>
  );
}
