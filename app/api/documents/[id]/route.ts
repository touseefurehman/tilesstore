import { requireAdmin } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Sends a stored document. ?download=1 saves it instead of opening it in the browser. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  const found = Number.isInteger(id) && id > 0 ? await getStore().getDocData(id) : null;
  if (!found) return new Response("Not found", { status: 404 });
  const { doc, base64 } = found;
  const inline = !new URL(req.url).searchParams.has("download") && /^(application\/pdf|image\/(png|jpeg|gif|webp))$/.test(doc.mime);
  return new Response(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": inline ? doc.mime : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
