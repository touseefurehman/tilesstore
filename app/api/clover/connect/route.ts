import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { authorizeUrl, cloverConfigured } from "@/lib/clover";

/** Sends the owner to Clover to approve the connection. */
export async function GET(req: NextRequest) {
  await requireAdmin();
  if (!cloverConfigured()) return NextResponse.redirect(new URL("/settings", req.url));
  const res = NextResponse.redirect(authorizeUrl(new URL("/api/clover/callback", req.url).href));
  res.cookies.set("clover_connect", "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/clover", maxAge: 600 });
  return res;
}
