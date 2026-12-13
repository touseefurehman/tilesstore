"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { money } from "@/lib/format";

export type OpenPayment = { id: string; amountCents: number; when: string; note: string };
export type CardReply = { status?: "done" | "failed" | "unknown"; saleId?: number; note?: string };

export async function cardCall(id: string, op: "pay" | "check" | "dismiss"): Promise<CardReply> {
  try {
    const r = await fetch(`/api/card/${id}/${op}`, { method: "POST", redirect: "error" });
    const body: CardReply = await r.json();
    if (body.status) return body;
  } catch { /* fall through */ }
  return { status: "unknown", note: "Lost the connection. Check the machine, then press Check again." };
}

const NOT_CHARGED = "Only continue if the machine or Clover's website shows this payment was NOT approved.\n\nMark it as not charged?";

/** Card payments whose outcome isn't known yet. */
export function OpenPayments({ list }: { list: OpenPayment[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  async function run(id: string, op: "check" | "dismiss") {
    if (op === "dismiss" && !window.confirm(NOT_CHARGED)) return;
    setBusy(id);
    const r = await cardCall(id, op);
    setBusy("");
    if (r.status === "done") { router.refresh(); return router.push(`/invoices/${r.saleId}`); } // saved by an API route, which can't clear the browser's page cache
    setNotes((n) => ({ ...n, [id]: r.note ?? "" }));
    if (r.status === "failed") router.refresh();
  }
  return (
    <>
      {list.map((p) => (
        <div key={p.id} className="msg err pay-open" role="alert">
          <div><b>Card payment of {money(p.amountCents)} needs checking</b> <small>({p.when})</small><br />{notes[p.id] || p.note || "We never heard back from the card machine."}</div>
          <div className="row">
            <button type="button" className="btn sm" disabled={busy === p.id} onClick={() => run(p.id, "check")}>{busy === p.id ? "Checking…" : "Check again"}</button>
            <button type="button" className="btn ghost sm" disabled={busy === p.id} onClick={() => run(p.id, "dismiss")}>Not charged</button>
          </div>
        </div>
      ))}
    </>
  );
}
