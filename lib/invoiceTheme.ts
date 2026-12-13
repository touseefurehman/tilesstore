/** Colours and fonts of the printed customer invoice, chosen in Settings → Invoice colours. */
export type InvoiceTheme = {
  band: string; // top band behind the business name
  bandText: string; // business name and the word INVOICE
  text: string; // ordinary text
  muted: string; // units and SKUs under each line
  label: string; // SOLD TO, INVOICE NUMBER, SUBTOTAL…
  headBg: string; // column titles background
  headText: string; // column titles text
  lines: string; // table borders
  total: string; // the TOTAL row
  free: string; // the FREE tag
  thanks: string; // message at the bottom
  paper: string; // page background
  font: InvoiceFont;
};

export type InvoiceFont = "classic" | "modern" | "elegant";
export const INVOICE_FONTS: Record<InvoiceFont, { label: string; body: string; title: string }> = {
  classic: { label: "Classic", body: "Arial, Helvetica, sans-serif", title: '"Times New Roman", Times, serif' },
  modern: { label: "Modern", body: "Inter, -apple-system, \"Segoe UI\", Roboto, sans-serif", title: "Inter, -apple-system, \"Segoe UI\", Roboto, sans-serif" },
  elegant: { label: "Elegant", body: "Georgia, \"Times New Roman\", serif", title: "Georgia, \"Times New Roman\", serif" },
};

export const COLOR_KEYS = ["band", "bandText", "text", "muted", "label", "headBg", "headText", "lines", "total", "free", "thanks", "paper"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

/** What each colour paints, in the order the picker shows them. */
export const COLOR_LABELS: Record<ColorKey, string> = {
  band: "Top band", bandText: "Business name & “INVOICE”", text: "Main text", muted: "Small text (units, SKUs)",
  label: "Labels (Sold to, Invoice number…)", headBg: "Column titles background", headText: "Column titles text",
  lines: "Borders and lines", total: "Total row", free: "“FREE” tag", thanks: "Thank-you message", paper: "Paper",
};

export const DEFAULT_INVOICE_THEME: InvoiceTheme = {
  band: "#000080", bandText: "#ffffff", text: "#111111", muted: "#555555", label: "#111111", headBg: "#e3e3e3", headText: "#111111",
  lines: "#111111", total: "#111111", free: "#1f7a4a", thanks: "#111111", paper: "#ffffff", font: "classic",
};

const preset = (name: string, t: Partial<InvoiceTheme>) => ({ name, theme: { ...DEFAULT_INVOICE_THEME, ...t } });
export const INVOICE_PRESETS = [
  preset("Classic navy", {}),
  preset("Emir burgundy", { band: "#820019", label: "#5e0012", headBg: "#f6e8eb", headText: "#5e0012", lines: "#c9a2ab", total: "#820019", thanks: "#820019", font: "modern" }),
  preset("Charcoal", { band: "#2b2b2e", headBg: "#ececee", lines: "#9a9aa2", label: "#2b2b2e", total: "#111111", font: "modern" }),
  preset("Forest", { band: "#1f4d3a", label: "#1f4d3a", headBg: "#e5efe9", headText: "#1f4d3a", lines: "#9bb8a8", total: "#1f4d3a", thanks: "#1f4d3a", font: "elegant" }),
  preset("Ocean", { band: "#0f5f7a", label: "#0f5f7a", headBg: "#e2f0f5", headText: "#0f5f7a", lines: "#93bfcd", total: "#0f5f7a", thanks: "#0f5f7a", font: "modern" }),
  preset("Terracotta", { band: "#a8482c", label: "#7a3420", headBg: "#f7ebe5", headText: "#7a3420", lines: "#d4ac9c", total: "#a8482c", thanks: "#a8482c", paper: "#fffdfa", font: "elegant" }),
  preset("Gold & black", { band: "#111111", bandText: "#d4af37", label: "#8a6d1c", headBg: "#111111", headText: "#d4af37", lines: "#8a8a8a", total: "#8a6d1c", thanks: "#8a6d1c", font: "elegant" }),
  preset("Ink saver", { band: "#ffffff", bandText: "#111111", headBg: "#ffffff", lines: "#111111", font: "classic" }),
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Keeps only valid colours and fonts; anything missing or bad falls back to the default. */
export function cleanTheme(input: unknown): InvoiceTheme {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_INVOICE_THEME };
  for (const k of COLOR_KEYS) { const v = src[k]; if (typeof v === "string" && HEX.test(v)) out[k] = v.toLowerCase(); }
  if (typeof src.font === "string" && Object.hasOwn(INVOICE_FONTS, src.font)) out.font = src.font as InvoiceFont;
  return out;
}

/** The theme as CSS custom properties, set on the invoice element. */
export function themeStyle(t: InvoiceTheme): React.CSSProperties {
  const f = INVOICE_FONTS[t.font];
  return {
    "--inv-band": t.band, "--inv-band-text": t.bandText, "--inv-text": t.text, "--inv-muted": t.muted, "--inv-label": t.label,
    "--inv-head-bg": t.headBg, "--inv-head-text": t.headText, "--inv-line": t.lines, "--inv-total": t.total, "--inv-free": t.free,
    "--inv-thanks": t.thanks, "--inv-paper": t.paper, "--inv-font": f.body, "--inv-title-font": f.title,
  } as React.CSSProperties;
}
