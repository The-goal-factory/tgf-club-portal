import { InviteNotice } from "@/components/InviteNotice";
import { requireRole } from "@/modules/auth/session";
import { listTeams } from "@/modules/clubs/queries";
import { invitationStatus, listCoaches, listInvitations } from "@/modules/clubs/members";
import { inviteMember } from "../../invitations/actions";

/** Coaches (redesign: Coaches): totals, invite form, one table of coaches and invitations. */
export default async function ClubCoaches({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; msg?: string }>;
}) {
  const session = await requireRole("club_admin");
  const { invite, msg } = await searchParams;
  const clubId = session.memberships.find((m) => m.role === "club_admin")?.club_id ?? session.clubId;
  if (!clubId) return <p className="alert">Your account is not linked to a club yet.</p>;

  const [teams, coaches, invitations] = await Promise.all([listTeams(clubId), listCoaches(clubId), listInvitations(clubId)]);
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";

  // One row per person and team: coaches with access first, then invitations not used yet.
  const active = coaches.map((c) => ({
    key: `c-${c.profile?.email}-${c.team_id}`,
    name: c.profile?.full_name || "—",
    email: c.profile?.email ?? "—",
    team: teamName(c.team_id),
    status: "Active" as const,
  }));
  const activeKeys = new Set(coaches.map((c) => `${(c.profile?.email ?? "").toLowerCase()}|${c.team_id}`));
  const pending = invitations
    .filter((i) => i.role === "coach" && !activeKeys.has(`${i.email.toLowerCase()}|${i.team_id}`))
    .map((i) => {
      const st = invitationStatus(i);
      return {
        key: `i-${i.id}`,
        name: i.full_name || "—",
        email: i.email,
        team: teamName(i.team_id),
        status: st === "Pending" ? ("Invitation sent" as const) : st === "Expired" ? ("Expired" as const) : ("Active" as const),
      };
    });
  const rows = [...active, ...pending];
  const pendingCount = pending.filter((r) => r.status === "Invitation sent").length;
  const covered = new Set(coaches.map((c) => c.team_id).filter(Boolean)).size;

  return (
    <>
      <header>
        <p className="eb">Your club</p>
        <h1 className="h" style={{ fontSize: 56, marginTop: 10 }}>Coaches</h1>
        <p className="muted" style={{ margin: "12px 0 0" }}>Each coach sees and orders for their own team only.</p>
      </header>

      <InviteNotice invite={invite} msg={msg} />

      <section className="totals">
        <div><div className="h">{active.length}</div><p>Coaches with access</p></div>
        <div><div className="h">{pendingCount}</div><p>Invitations pending</p></div>
        <div><div className="h">{covered} of {teams.length}</div><p>Teams covered</p></div>
      </section>

      <section className="card card--dark pad" style={{ padding: 32 }}>
        <h2 className="h" style={{ fontSize: 26, color: "#fff" }}>Invite a coach</h2>
        <p style={{ margin: "6px 0 20px", fontSize: 14, color: "var(--side-muted)" }}>
          If they already have a portal account, they get access right away. Otherwise they receive an email to create their password.
        </p>
        {teams.length === 0 ? (
          <p style={{ color: "var(--side-muted)" }}>Your club has no teams yet. Ask The Goal Factory to create them first.</p>
        ) : (
          <form action={inviteMember} className="g" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", alignItems: "end" }}>
            <input type="hidden" name="role" value="coach" />
            <input type="hidden" name="clubId" value={clubId} />
            <input type="hidden" name="returnTo" value="/club/coaches" />
            <label className="field" style={{ color: "#F4F2EE" }}>
              Full name
              <input className="input" name="fullName" required minLength={2} maxLength={120} />
            </label>
            <label className="field" style={{ color: "#F4F2EE" }}>
              Email
              <input className="input" name="email" type="email" required />
            </label>
            <label className="field" style={{ color: "#F4F2EE" }}>
              Team
              <select className="input" name="teamId" required defaultValue="">
                <option value="" disabled>Choose a team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}{t.age_group ? ` · ${t.age_group}` : ""}</option>
                ))}
              </select>
            </label>
            <button className="btn btn--inverse" type="submit">Send invitation</button>
          </form>
        )}
      </section>

      <section>
        <h2 className="h" style={{ fontSize: 26, marginBottom: 16 }}>Coaches and invitations</h2>
        {rows.length === 0 ? (
          <div className="card pad muted">No coaches yet. Invite the first one above.</div>
        ) : (
          <div className="tblwrap">
            <table style={{ minWidth: 640 }}>
              <thead><tr><th>Name</th><th>Email</th><th>Team</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td style={{ fontWeight: 600 }}>{r.name}</td>
                    <td>{r.email}</td>
                    <td>{r.team}</td>
                    <td>
                      <span className={`chip ${r.status === "Active" ? "chip--ok" : r.status === "Expired" ? "chip--err" : "chip--warn"}`}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
