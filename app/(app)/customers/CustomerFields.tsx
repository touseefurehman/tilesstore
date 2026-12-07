import type { Customer } from "@/lib/types";

const textarea = { font: "inherit", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, width: "100%" } as const;

export function CustomerFields({ c }: { c?: Customer }) {
  return (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <label htmlFor="c-name">Name</label><input id="c-name" name="name" required maxLength={200} defaultValue={c?.name} />
      <div className="grid g2" style={{ margin: "10px 0" }}>
        <div><label htmlFor="c-phone">Phone</label><input id="c-phone" name="phone" type="tel" maxLength={40} defaultValue={c?.phone} /></div>
        <div><label htmlFor="c-email">Email</label><input id="c-email" name="email" type="email" maxLength={200} defaultValue={c?.email} /></div>
      </div>
      <label htmlFor="c-address">Address</label><textarea id="c-address" name="address" rows={2} maxLength={500} defaultValue={c?.address} style={textarea} />
      <label htmlFor="c-notes" style={{ marginTop: 10 }}>Notes (private, not on invoices)</label><textarea id="c-notes" name="notes" rows={3} maxLength={2000} defaultValue={c?.notes} style={textarea} />
    </>
  );
}
