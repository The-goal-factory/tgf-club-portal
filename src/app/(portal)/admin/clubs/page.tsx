import { InviteNotice } from "@/components/InviteNotice";
import { requireRole } from "@/modules/auth/session";
import { listClubs, listTeams } from "@/modules/clubs/queries";
import { inviteMember } from "../../invitations/actions";

export default async function AdminClubs({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; msg?: string }>;
}) {
  await requireRole("tgf_admin");
  const { invite, msg } = await searchParams;
  const [clubs, teams] = await Promise.all([listClubs(), listTeams()]);

  return (
    <>
      <div>
        <p className="eyebrow">Phase 3 adds creating clubs and teams</p>
        <h1>Clubs & Teams</h1>
      </div>
      <div className="grid">
        {clubs.map((c) => (
          <div key={c.id} className="card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div className="crest" style={{ background: c.color ?? "#333", width: 40, height: 40, fontSize: 14 }} aria-hidden>
              {c.short_name}
            </div>
            <div>
              <b>{c.name}</b>
              <div className="muted" style={{ fontSize: 13 }}>
                {teams.filter((t) => t.club_id === c.id).length} teams · {c.shopify_tag}
              </div>
            </div>
          </div>
        ))}
      </div>
      <InviteNotice invite={invite} msg={msg} />
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Invite a club admin or coach</h2>
        <p className="muted" style={{ marginTop: 0 }}>A club admin manages the whole club. A coach needs a team from the same club.</p>
        <form action={inviteMember} className="grid" style={{ alignItems: "end" }}>
          <input type="hidden" name="returnTo" value="/admin/clubs" />
          <label className="field">
            Full name
            <input className="input" name="fullName" required minLength={2} maxLength={120} />
          </label>
          <label className="field">
            Email
            <input className="input" name="email" type="email" required />
          </label>
          <label className="field">
            Club
            <select className="input" name="clubId" required defaultValue="">
              <option value="" disabled>Choose a club</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Role
            <select className="input" name="role" required defaultValue="coach">
              <option value="coach">Coach</option>
              <option value="club_admin">Club admin</option>
            </select>
          </label>
          <label className="field">
            Team (coaches only)
            <select className="input" name="teamId" defaultValue="">
              <option value="">—</option>
              {clubs.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {teams
                    .filter((t) => t.club_id === c.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="btn primary" type="submit">Send invitation</button>
        </form>
      </section>
    </>
  );
}
