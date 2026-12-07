import Link from "next/link";
import { num } from "@/lib/format";
import { PAGE, type Params } from "@/lib/filters";

export function Pager({ path, params, page, pages, total }: { path: string; params: Params; page: number; pages: number; total: number }) {
  const to = (n: number) => `${path}?${new URLSearchParams({ ...params, page: String(n) })}`;
  return (
    <div className="pager">
      <span>{total ? `${num((page - 1) * PAGE + 1)}–${num(Math.min(total, page * PAGE))} of ${num(total)}` : "0 results"}</span>
      {pages > 1 && <span className="row">
        {page > 1 && <Link className="btn ghost sm" href={to(page - 1)}>Previous</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link className="btn ghost sm" href={to(page + 1)}>Next</Link>}
      </span>}
    </div>
  );
}
