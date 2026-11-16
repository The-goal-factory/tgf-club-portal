import { requireRole } from "@/modules/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function RosterPage() {
  const session = await requireRole("coach");
  const supabase = await createClient();
  const { data: players } = await supabase
    .from("players")
    .select("id, first_name, last_name, jersey_number, jersey_size, shorts_size, socks_size")
    .eq("team_id", session.teamId ?? "")
    .eq("active", true)
    .order("jersey_number");

  return (
    <>
      <div>
        <p className="eyebrow">Phase 5 adds editing and Excel/CSV import</p>
        <h1>Team Roster</h1>
      </div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr><th>#</th><th>Player</th><th>Jersey</th><th>Shorts</th><th>Socks</th></tr>
          </thead>
          <tbody>
            {(players ?? []).map((p) => (
              <tr key={p.id}>
                <td><b>{p.jersey_number ?? "—"}</b></td>
                <td>{p.first_name} {p.last_name}</td>
                <td>{p.jersey_size ?? "—"}</td>
                <td>{p.shorts_size ?? "—"}</td>
                <td>{p.socks_size ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
