import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/modules/auth/session";
import { adminTeams, TEAM_COOKIE } from "@/modules/auth/workspace";

/** Club admins: choose the team to work on in the coach screens (roster, new order).
 *  /coach/switch?team=<id>&next=/coach/roster — only teams of the admin's own club are accepted. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const nextParam = url.searchParams.get("next") ?? "/coach";
  // Only same-site coach pages, never an outside address.
  const next = /^\/coach(\/[\w\-/]*)?$/.test(nextParam) ? nextParam : "/coach";

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login?error=no-access", url));
  if (session.role !== "club_admin") return NextResponse.redirect(new URL(next, url));

  const teamId = url.searchParams.get("team") ?? "";
  const teams = await adminTeams(session);
  const res = NextResponse.redirect(new URL(next, url));
  if (teams.some((t) => t.id === teamId)) {
    res.cookies.set(TEAM_COOKIE, teamId, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 90 });
  }
  return res;
}
