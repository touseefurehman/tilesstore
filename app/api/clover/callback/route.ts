import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { CloverError, cloverConfigured, connect } from "@/lib/clover";

/** Clover sends the owner back here. connect() also checks it is the right merchant. */
export async function GET(req: NextRequest) {
  await requireAdmin();
  const code = req.nextUrl.searchParams.get("code");
  let msg = "connected";
  if (!cloverConfigured() || !code || !req.cookies.get("clover_connect")) msg = "The connection was not started from Settings. Please try again.";
  else try { await connect(code); } catch (e) { if (!(e instanceof CloverError)) console.error(e); msg = e instanceof CloverError ? e.message : "Could not reach Clover. Please try again."; }
  const res = NextResponse.redirect(new URL(`/settings?${new URLSearchParams({ clover: msg })}`, req.url));
  res.cookies.set("clover_connect", "", { path: "/api/clover", maxAge: 0 });
  return res;
}
