import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/modules/auth/session";
import { TEAM_COOKIE, workTeams } from "@/modules/auth/workspace";

/** Choose the team to work on in the coach screens (roster, new order): a coach with several teams,
 *  or a club admin. /coach/switch?team=<id>&next=/coach/roster — only the user's own teams
 *  (a coach's teams, or the teams of a club admin's club) are accepted. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const nextParam = url.searchParams.get("next") ?? "/coach";
  // Only same-site coach pages, never an outside address.
  const next = /^\/coach(\/[\w\-/]*)?$/.test(nextParam) ? nextParam : "/coach";

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login?error=no-access", url));
  if (session.role === "tgf_admin") return NextResponse.redirect(new URL(next, url));

  const teamId = url.searchParams.get("team") ?? "";
  const teams = await workTeams(session);
  const res = NextResponse.redirect(new URL(next, url));
  if (teams.some((t) => t.id === teamId)) {
    res.cookies.set(TEAM_COOKIE, teamId, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 90 });
  }
  return res;
}
