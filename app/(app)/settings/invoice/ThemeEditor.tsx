"use client";
import { useState, useTransition } from "react";
import { saveInvoiceTheme } from "@/app/actions";
import { InvoiceSheet, type InvoiceRow, type InvoiceSheetProps } from "@/components/InvoiceSheet";
import { COLOR_KEYS, COLOR_LABELS, DEFAULT_INVOICE_THEME, INVOICE_FONTS, INVOICE_PRESETS, type InvoiceFont, type InvoiceTheme } from "@/lib/invoiceTheme";
import type { Tax } from "@/lib/tax";

const same = (a: InvoiceTheme, b: InvoiceTheme) => JSON.stringify(a) === JSON.stringify(b);

/** Sample lines for the preview: a discount, a free tile and an ordinary item. */
const ROWS: InvoiceRow[] = [
  { qty: 120, unit: "sq ft", name: "Porcelain Calacatta 24×48 Matte", sku: "PC-2448-CM", listCents: 549, offCents: 6588, free: false, amountCents: 59292 },
  { qty: 1, unit: "box", name: "Porcelain Calacatta 24×48 Matte", sku: "PC-2448-CM", listCents: 4392, offCents: 4392, free: true, amountCents: 0 },
  { qty: 4, unit: "bags", name: "Thinset Mortar Grey 25 kg", sku: "TM-25-G", listCents: 2899, offCents: 0, free: false, amountCents: 11596 },
];

export function ThemeEditor({ initial, biz, taxes }: { initial: InvoiceTheme; biz: InvoiceSheetProps["biz"]; taxes: Tax[] }) {
  const [theme, setTheme] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const set = (patch: Partial<InvoiceTheme>) => { setTheme((t) => ({ ...t, ...patch })); setMsg({}); };
  const dirty = !same(theme, saved);

  const subtotal = ROWS.reduce((a, r) => a + r.amountCents, 0), off = ROWS.reduce((a, r) => a + r.offCents, 0);
  const taxLines = taxes.map((t) => ({ ...t, cents: Math.round((subtotal * t.pct) / 100) }));
  const total = subtotal + taxLines.reduce((a, t) => a + t.cents, 0);

  const save = () => start(async () => {
    try {
      const r = await saveInvoiceTheme(theme);
      setMsg(r);
      if (!r.error) setSaved(theme);
    } catch { setMsg({ error: "No reply from the server. Please try again." }); }
  });

  return (
    <div className="theme-ed">
      <div className="theme-side">
        <div className="card">
          <h2>Ready-made looks</h2>
          <div className="theme-presets">
            {INVOICE_PRESETS.map((p) => (
              <button key={p.name} type="button" className={`theme-preset${same(p.theme, theme) ? " on" : ""}`} onClick={() => set(p.theme)} aria-pressed={same(p.theme, theme)}>
                <span className="theme-mini" style={{ background: p.theme.paper, borderColor: p.theme.lines }}>
                  <span style={{ background: p.theme.band, color: p.theme.bandText, fontFamily: INVOICE_FONTS[p.theme.font].title }}>INVOICE</span>
                  <span style={{ background: p.theme.headBg, borderColor: p.theme.lines }} />
                  <span style={{ background: p.theme.total }} />
                </span>
                {p.name}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>Font</h2>
          <div className="theme-fonts" role="radiogroup" aria-label="Invoice font">
            {(Object.keys(INVOICE_FONTS) as InvoiceFont[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={theme.font === f} className={theme.font === f ? "on" : ""} onClick={() => set({ font: f })} style={{ fontFamily: INVOICE_FONTS[f].title }}>
                <b>Aa</b>{INVOICE_FONTS[f].label}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>Colour of each part</h2>
          <div className="theme-colors">
            {COLOR_KEYS.map((k) => (
              <label key={k} className="theme-color">
                <input type="color" value={theme[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<InvoiceTheme>)} />
                <span>{COLOR_LABELS[k]}</span>
                <code>{theme[k].toUpperCase()}</code>
              </label>
            ))}
          </div>
        </div>

        <div className="card theme-actions">
          {msg.error && <div className="msg err" role="alert">{msg.error}</div>}
          {msg.ok && !dirty && <div className="msg ok" role="status">{msg.ok}</div>}
          <div className="row wrap">
            <button className="btn" type="button" onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : dirty ? "Save colours" : "Saved"}</button>
            <button className="btn ghost" type="button" onClick={() => set(saved)} disabled={pending || !dirty}>Undo changes</button>
            <button className="btn ghost" type="button" onClick={() => set(DEFAULT_INVOICE_THEME)} disabled={pending || same(theme, DEFAULT_INVOICE_THEME)}>Back to original</button>
          </div>
          <p className="hint" style={{ margin: "8px 0 0" }}>Applies to every invoice, old and new, on screen and when printed.</p>
        </div>
      </div>

      <div className="theme-preview">
        <div className="theme-preview-label">Preview {dirty && <span className="badge b-warn">Not saved yet</span>}</div>
        <div className="theme-zoom">
          <InvoiceSheet
            biz={biz}
            theme={theme}
            soldTo={{ name: "Jordan Smith", lines: ["123 Sample Street NW, Calgary AB", "(403) 555-0199"] }}
            meta={[["INVOICE NUMBER", "INV-00042"], ["INVOICE DATE", new Date().toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" })], ["SERVED BY", "Sara"], ["PAYMENT", "Debit"]]}
            rows={ROWS}
            subtotalCents={subtotal + off}
            savedCents={off}
            taxes={taxLines}
            totalLabel="TOTAL"
            totalCents={total}
          />
        </div>
      </div>
    </div>
  );
}
