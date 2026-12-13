import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { canOpen } from "@/lib/access";

/** Every route except /login requires a valid session; cashiers only reach their own pages. */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === "/login") return NextResponse.next();

  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    if (canOpen(session.role, pathname)) return NextResponse.next();
    // an admin address typed or linked by a cashier: downloads are refused, pages go to the cashier's home
    if (pathname.startsWith("/api/") || pathname.startsWith("/export/")) return new NextResponse("Not allowed", { status: 403 });
    const home = req.nextUrl.clone();
    home.pathname = "/";
    home.search = "";
    return NextResponse.redirect(home);
  }

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  const res = NextResponse.redirect(url);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|brand/).*)"],
};
