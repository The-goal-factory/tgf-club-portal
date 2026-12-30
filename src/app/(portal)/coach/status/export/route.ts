import { requireWorkspace } from "@/modules/auth/workspace";
import { getTeam } from "@/modules/clubs/queries";
import { filterRows, statusCsv, teamStatus } from "@/modules/roster/status";

/** CSV of the player status view (same filter, same permissions, no prices). */
export async function GET(req: Request) {
  const { teamId } = await requireWorkspace();
  if (!teamId) return new Response("No team", { status: 403 });
  const f = new URL(req.url).searchParams.get("f") ?? undefined;
  const [team, status] = await Promise.all([getTeam(teamId), teamStatus(teamId)]);
  const slug = (team?.name ?? "team").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const name = `player-status-${slug}${f ? `-${f}` : ""}.csv`;
  return new Response(statusCsv(filterRows(status.players, f)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
