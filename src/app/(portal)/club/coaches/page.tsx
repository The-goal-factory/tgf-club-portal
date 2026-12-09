import { InviteNotice } from "@/components/InviteNotice";
import { requireRole } from "@/modules/auth/session";
import { listTeams } from "@/modules/clubs/queries";
import { invitationStatus, listCoaches, listInvitations } from "@/modules/clubs/members";
import { inviteMember } from "../../invitations/actions";

export default async function ClubCoaches({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; msg?: string }>;
}) {
  const session = await requireRole("club_admin");
  const { invite, msg } = await searchParams;
  const clubId = session.memberships.find((m) => m.role === "club_admin")?.club_id ?? session.clubId;
  if (!clubId) return <p className="alert">Your account is not linked to a club yet.</p>;

  const [teams, coaches, invitations] = await Promise.all([
    listTeams(clubId),
    listCoaches(clubId),
    listInvitations(clubId),
  ]);
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";

  return (
    <>
      <div>
        <p className="eyebrow">Your club</p>
        <h1>Coaches</h1>
      </div>

      <InviteNotice invite={invite} msg={msg} />

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Invite a coach</h2>
        {teams.length === 0 ? (
          <p className="muted">Your club has no teams yet. Ask TGF to create them first.</p>
        ) : (
          <form action={inviteMember} className="grid" style={{ alignItems: "end" }}>
            <input type="hidden" name="role" value="coach" />
            <input type="hidden" name="clubId" value={clubId} />
            <input type="hidden" name="returnTo" value="/club/coaches" />
            <label className="field">
              Full name
              <input className="input" name="fullName" required minLength={2} maxLength={120} />
            </label>
            <label className="field">
              Email
              <input className="input" name="email" type="email" required />
            </label>
            <label className="field">
              Team
              <select className="input" name="teamId" required defaultValue="">
                <option value="" disabled>Choose a team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.age_group ? ` · ${t.age_group}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn primary" type="submit">Send invitation</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Coaches with access</h2>
        {coaches.length === 0 ? (
          <p className="muted">No coaches yet.</p>
        ) : (
          <div className="tblwrap"><table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Team</th></tr>
            </thead>
            <tbody>
              {coaches.map((c, i) => (
                <tr key={`${c.profile?.email ?? i}-${c.team_id}`}>
                  <td>{c.profile?.full_name || "—"}</td>
                  <td>{c.profile?.email ?? "—"}</td>
                  <td>{teamName(c.team_id)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Invitations</h2>
        {invitations.length === 0 ? (
          <p className="muted">No invitations sent yet.</p>
        ) : (
          <div className="tblwrap"><table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Team</th><th>Status</th></tr>
            </thead>
            <tbody>
              {invitations.map((i) => (
                <tr key={i.id}>
                  <td>{i.full_name || "—"}</td>
                  <td>{i.email}</td>
                  <td>{i.role === "club_admin" ? "Club admin" : teamName(i.team_id)}</td>
                  <td>{invitationStatus(i)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
