import { revalidatePath } from "next/cache";
import { currentUser } from "@/lib/auth";
import { cancel, check, CloverError, dismiss, pay, type CardResult } from "@/lib/clover";

export const maxDuration = 300; // the customer may take a couple of minutes to pay

const OPS: Record<string, (id: string) => Promise<CardResult>> = { pay, check, dismiss };

// A route rather than a server action: actions run one at a time, so Cancel would have to wait for the payment to finish.
export async function POST(_: Request, { params }: { params: Promise<{ id: string; op: string }> }) {
  if (!(await currentUser())) return Response.json({ status: "unknown", note: "Please sign in again, then check this payment." }, { status: 401 });
  const { id, op } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return Response.json({ status: "failed", note: "Payment not found." }, { status: 404 });
  try {
    if (op === "cancel") { await cancel(id); return Response.json({}); }
    if (!Object.hasOwn(OPS, op)) return Response.json({}, { status: 404 });
    const r = await OPS[op](id);
    revalidatePath("/", "layout");
    return Response.json(r);
  } catch (e) {
    if (!(e instanceof CloverError)) console.error(e);
    return Response.json({ status: "unknown", note: e instanceof CloverError ? e.message : "Something went wrong. Check the machine, then press Check again." });
  }
}
