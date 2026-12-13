import { randomBytes } from "node:crypto";
import { currentUser } from "@/lib/auth";
import { checkCashierLimits, parseCheckout } from "@/lib/checkout";
import { cloverStatus } from "@/lib/clover";
import { getStore, UserError } from "@/lib/store";

/** Saves a card payment that is about to be taken, and returns its id. Nothing is charged yet. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  try {
    const body = await req.json();
    const input = { ...parseCheckout({ ...body, paymentMethod: "card" }), cashier: user.username };
    await checkCashierLimits(input, user.role);
    if (!(await cloverStatus()).ready) throw new UserError("The card machine isn't set up. See Settings.");
    const priced = await getStore().quote(input);
    if (priced.totalCents !== body.expectedCents) throw new UserError("A price or the tax changed. Reload the page and check the total.");
    if (priced.totalCents < 1) throw new UserError("There is nothing to charge.");
    const id = randomBytes(16).toString("hex"); // Clover allows up to 32 characters
    await getStore().addCard({ id, status: "new", amountCents: priced.totalCents, createdAt: new Date().toISOString(), input, priced });
    return Response.json({ id });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ error: "Something went wrong. Nothing was charged." }, { status: 500 });
  }
}
