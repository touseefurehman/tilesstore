import type { Product } from "./types";

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(" ").filter((w) => w.length > 1);

/** How alike two words are: 1 = same, partly for one starting with the other (e.g. "grout" / "grouts"). */
const wordScore = (a: string, b: string) => (a === b ? 1 : a.length > 2 && b.length > 2 && (a.startsWith(b) || b.startsWith(a)) ? 0.7 : 0);

/** Our products closest to an invoice line, best first. A matching SKU wins outright. */
export function closest(products: Product[], description: string, sku = "", max = 5): { product: Product; score: number }[] {
  const want = words(description);
  const code = sku.trim().toLowerCase();
  return products
    .map((p) => {
      if (code && p.sku.toLowerCase() === code) return { product: p, score: 10 };
      const have = words(`${p.name} ${p.sku} ${p.category} ${p.subcategory}`);
      let score = 0;
      for (const w of want) score += Math.max(0, ...have.map((h) => wordScore(w, h)));
      return { product: p, score: want.length ? score / Math.sqrt(want.length * Math.max(1, words(p.name).length)) : 0 };
    })
    .filter((m) => m.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}
