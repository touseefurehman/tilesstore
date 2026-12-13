import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { getStore } from "@/lib/store";
import { createFolder, deleteDoc, deleteFolder, moveDoc, uploadDocs } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { dateShort } from "@/lib/format";
import type { DocFolder } from "@/lib/types";

export const dynamic = "force-dynamic";

const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`);

export default async function Page({ searchParams }: { searchParams: Promise<{ folder?: string; q?: string }> }) {
  await requireAdmin(); // cashiers never reach this page (proxy.ts sends them home); checked here too
  const sp = await searchParams;
  const store = getStore();
  const [folders, docs] = await Promise.all([store.listFolders(), store.listDocs()]);
  const here = folders.find((f) => f.id === Number(sp.folder)) ?? null;
  const q = (sp.q ?? "").trim().toLowerCase();

  // path from the top down to this folder
  const path: DocFolder[] = [];
  for (let f = here; f; f = folders.find((x) => x.id === f!.parentId) ?? null) path.unshift(f);
  const fullName = (f: DocFolder) => { const names = [f.name]; let p = folders.find((x) => x.id === f.parentId); while (p) { names.unshift(p.name); p = folders.find((x) => x.id === p!.parentId); } return names.join(" / "); };
  const inside = (id: number | null) => ({ folders: folders.filter((f) => f.parentId === id).length, docs: docs.filter((d) => d.folderId === id).length });

  const subfolders = q ? [] : folders.filter((f) => f.parentId === (here?.id ?? null));
  const files = q ? docs.filter((d) => `${d.name} ${d.note}`.toLowerCase().includes(q)) : docs.filter((d) => d.folderId === (here?.id ?? null));
  const folderOptions = [...folders].sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const empty = here && !inside(here.id).folders && !inside(here.id).docs;

  return (
    <>
      <h1>Documents</h1>
      <p className="sub">Keep import invoices, customs clearance papers and other files together. Make folders to keep things organised.</p>

      <div className="grid split-form">
        <div>
          <ActionForm action={uploadDocs} submit="Upload" pendingText="Uploading…" className="card">
            <h2>Upload to {here ? `“${here.name}”` : "Documents"}</h2>
            <input type="hidden" name="folder" value={here?.id ?? ""} />
            <input type="file" name="files" multiple required />
            <label style={{ marginTop: 10 }}>Note (optional)</label>
            <input name="note" maxLength={500} placeholder="e.g. Container MSCU1234, cleared Dec 4" />
            <p className="hint" style={{ margin: "6px 0 0" }}>Up to 4 MB per file.</p>
          </ActionForm>
          <div style={{ marginTop: 16 }}>
            <ActionForm action={createFolder} submit="Create folder" className="card" ghost>
              <h2>New folder{here ? ` in “${here.name}”` : ""}</h2>
              <input type="hidden" name="parent" value={here?.id ?? ""} />
              <input name="name" required maxLength={80} placeholder="e.g. Customs 2026" />
            </ActionForm>
          </div>
        </div>

        <div>
          <form className="row" style={{ marginBottom: 12 }}>
            {here && <input type="hidden" name="folder" value={here.id} />}
            <input name="q" defaultValue={sp.q} placeholder="Search all documents by name or note…" />
            <button className="btn ghost">Search</button>
          </form>
          <div className="crumbs">
            <Link href="/documents">Documents</Link>
            {path.map((f) => <span key={f.id}>/ <Link href={`/documents?folder=${f.id}`}>{f.name}</Link></span>)}
            {q && <span>· results for “{sp.q}” <Link href={here ? `/documents?folder=${here.id}` : "/documents"}>clear</Link></span>}
          </div>

          {subfolders.length > 0 && (
            <div className="folders">
              {subfolders.map((f) => { const n = inside(f.id); return (
                <Link key={f.id} className="folder" href={`/documents?folder=${f.id}`}>
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="var(--brand)" strokeWidth="1.8" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                  <span>{f.name}<small>{n.docs} file{n.docs === 1 ? "" : "s"}{n.folders ? ` · ${n.folders} folder${n.folders === 1 ? "" : "s"}` : ""}</small></span>
                </Link>
              ); })}
            </div>
          )}

          <div className="card table-card">
            <table>
              <thead><tr><th>Name</th><th>Added</th><th className="r">Size</th><th>Move to</th><th /></tr></thead>
              <tbody>
                {files.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <a className="tlink" href={`/api/documents/${d.id}`} target="_blank" rel="noopener"><b>{d.name}</b></a>
                      {d.note && <><br /><small className="mute">{d.note}</small></>}
                      {q && <><br /><small className="mute">in {d.folderId ? fullName(folders.find((f) => f.id === d.folderId)!) : "Documents"}</small></>}
                    </td>
                    <td className="nowrap">{dateShort(d.createdAt)}</td>
                    <td className="r nowrap">{size(d.size)}</td>
                    <td>
                      <ActionForm action={moveDoc} submit="Move" className="inline-form" ghost>
                        <input type="hidden" name="id" value={d.id} />
                        <select name="folder" defaultValue={d.folderId ?? ""} aria-label={`Move ${d.name} to`}>
                          <option value="">Documents (top)</option>
                          {folderOptions.map((f) => <option key={f.id} value={f.id}>{fullName(f)}</option>)}
                        </select>
                      </ActionForm>
                    </td>
                    <td className="r">
                      <div className="row" style={{ justifyContent: "flex-end" }}>
                        <a className="btn ghost sm" href={`/api/documents/${d.id}?download=1`}>Download</a>
                        <ActionForm action={deleteDoc} submit="Delete" className="inline-form" ghost confirm={`Delete “${d.name}”? This can't be undone.`}><input type="hidden" name="id" value={d.id} /></ActionForm>
                      </div>
                    </td>
                  </tr>
                ))}
                {!files.length && <tr><td colSpan={5} className="empty">{q ? "No documents match." : "No files here yet."}</td></tr>}
              </tbody>
            </table>
          </div>
          {empty && (
            <ActionForm action={deleteFolder} submit={`Delete empty folder “${here.name}”`} className="noprint" ghost confirm={`Delete the folder “${here.name}”?`}>
              <input type="hidden" name="id" value={here.id} />
              <input type="hidden" name="parent" value={here.parentId ?? ""} />
            </ActionForm>
          )}
        </div>
      </div>
    </>
  );
}
