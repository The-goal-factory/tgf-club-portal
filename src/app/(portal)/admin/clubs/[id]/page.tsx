import { ClubCrest } from "@/components/ClubCrest";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InviteNotice } from "@/components/InviteNotice";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { getClubDetail } from "@/modules/clubs/admin";
import { invitationStatus, listInvitations } from "@/modules/clubs/members";
import { getClub } from "@/modules/clubs/queries";
import { inviteMember } from "../../../invitations/actions";
import {
  createSeasonAction,
  createTeamAction,
  removeMemberAction,
  setCurrentSeasonAction,
  removeLogoAction,
  updateClubAction,
  uploadLogoAction,
} from "../actions";
import { ClubFields } from "../ClubFields";

const GENDER_LABEL: Record<string, string> = { boys: "Boys", girls: "Girls", coed: "Coed" };

export default async function AdminClubDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; invite?: string; msg?: string }>;
}) {
  await requireRole("tgf_admin");
  const { id } = await params;
  const { ok, error, invite, msg } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const club = await getClub(id);
  if (!club) notFound();
  const [{ seasons, teams, members }, invitations] = await Promise.all([getClubDetail(id), listInvitations(id)]);

  const seasonName = (sid: string | null) => seasons.find((s) => s.id === sid)?.name ?? "—";
  const teamName = (tid: string | null) => teams.find((t) => t.id === tid)?.name ?? "—";
  const current = seasons.find((s) => s.is_current);
  const self = `/admin/clubs/${id}`;
  const pending = invitations.filter((i) => invitationStatus(i) !== "Active");

  return (
    <>
      <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
        <ClubCrest club={club} />
        <div>
          <p className="eyebrow">
            <Link href="/admin/clubs">Clubs & Teams</Link> · {club.shopify_tag}
          </p>
          <h1 style={{ margin: 0 }}>{club.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {teams.length} teams · {current ? `Current season ${current.name}` : "No current season"}
            {club.status === "inactive" ? " · Inactive" : ""}
          </p>
        </div>
      </div>

      <Notice ok={ok} error={error} />
      <InviteNotice invite={invite} msg={msg} />

      {/* Teams ----------------------------------------------------------------------- */}
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Teams</h2>
        {teams.length === 0 ? (
          <p className="muted">No teams yet.</p>
        ) : (
          <div className="tblwrap">
            <table>
              <thead>
                <tr><th>Team</th><th>Age group</th><th>Gender</th><th>Season</th><th>Players</th><th>Coaches</th></tr>
              </thead>
              <tbody>
                {teams.map((t) => {
                  const coaches = members.filter((m) => m.role === "coach" && m.team_id === t.id);
                  return (
                    <tr key={t.id}>
                      <td><b>{t.name}</b></td>
                      <td>{t.age_group ?? "—"}</td>
                      <td>{t.gender ? GENDER_LABEL[t.gender] ?? t.gender : "—"}</td>
                      <td>{seasonName(t.season_id)}</td>
                      <td>{t.players?.[0]?.count ?? 0}</td>
                      <td>{coaches.length ? coaches.map((c) => c.profile?.full_name || c.profile?.email).join(", ") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <h3>Add a team</h3>
        <form action={createTeamAction} className="grid" style={{ alignItems: "end" }}>
          <input type="hidden" name="clubId" value={id} />
          <label className="field">
            Team name
            <input className="input" name="name" required minLength={2} maxLength={60} placeholder="U12 Boys" />
          </label>
          <label className="field">
            Age group
            <input className="input" name="ageGroup" maxLength={10} placeholder="U12" />
          </label>
          <label className="field">
            Gender
            <select className="input" name="gender" defaultValue="">
              <option value="">—</option>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
              <option value="coed">Coed</option>
            </select>
          </label>
          <label className="field">
            Season
            <select className="input" name="seasonId" defaultValue={current?.id ?? ""}>
              <option value="">No season</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.is_current ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary" type="submit">Add team</button>
        </form>
      </section>

      {/* Seasons --------------------------------------------------------------------- */}
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Seasons</h2>
        {seasons.length === 0 ? (
          <p className="muted">No seasons yet.</p>
        ) : (
          <div className="tblwrap">
            <table>
              <thead>
                <tr><th>Season</th><th>Starts</th><th>Ends</th><th></th></tr>
              </thead>
              <tbody>
                {seasons.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.name}</b></td>
                    <td>{s.starts_on ?? "—"}</td>
                    <td>{s.ends_on ?? "—"}</td>
                    <td>
                      {s.is_current ? (
                        <span className="pill">Current</span>
                      ) : (
                        <form action={setCurrentSeasonAction}>
                          <input type="hidden" name="clubId" value={id} />
                          <input type="hidden" name="seasonId" value={s.id} />
                          <button className="btn" type="submit">Make current</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h3>Add a season</h3>
        <form action={createSeasonAction} className="grid" style={{ alignItems: "end" }}>
          <input type="hidden" name="clubId" value={id} />
          <label className="field">
            Season name
            <input className="input" name="name" required minLength={2} maxLength={40} placeholder="Spring 2027" />
          </label>
          <label className="field">
            Starts
            <input className="input" name="startsOn" type="date" />
          </label>
          <label className="field">
            Ends
            <input className="input" name="endsOn" type="date" />
          </label>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" name="makeCurrent" defaultChecked={seasons.length === 0} />
            Make it the current season
          </label>
          <button className="btn primary" type="submit">Add season</button>
        </form>
      </section>

      {/* People ---------------------------------------------------------------------- */}
      <section className="card">
        <h2 style={{ marginTop: 0 }}>People with access</h2>
        {members.length === 0 ? (
          <p className="muted">Nobody from this club has access yet.</p>
        ) : (
          <div className="tblwrap">
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Team</th><th></th></tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.profile?.full_name || "—"}</td>
                    <td>{m.profile?.email ?? "—"}</td>
                    <td>{m.role === "club_admin" ? "Club admin" : "Coach"}</td>
                    <td>{m.role === "club_admin" ? "All teams" : teamName(m.team_id)}</td>
                    <td>
                      <form action={removeMemberAction}>
                        <input type="hidden" name="clubId" value={id} />
                        <input type="hidden" name="membershipId" value={m.id} />
                        <button className="btn" type="submit">Remove access</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pending.length > 0 && (
          <>
            <h3>Pending invitations</h3>
            <div className="tblwrap">
              <table>
                <thead>
                  <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {pending.map((i) => (
                    <tr key={i.id}>
                      <td>{i.full_name || "—"}</td>
                      <td>{i.email}</td>
                      <td>{i.role === "club_admin" ? "Club admin" : `Coach · ${teamName(i.team_id)}`}</td>
                      <td>{invitationStatus(i)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h3>Invite someone</h3>
        <form action={inviteMember} className="grid" style={{ alignItems: "end" }}>
          <input type="hidden" name="clubId" value={id} />
          <input type="hidden" name="returnTo" value={self} />
          <label className="field">
            Full name
            <input className="input" name="fullName" required minLength={2} maxLength={120} />
          </label>
          <label className="field">
            Email
            <input className="input" name="email" type="email" required />
          </label>
          <label className="field">
            Role
            <select className="input" name="role" defaultValue="coach">
              <option value="coach">Coach</option>
              <option value="club_admin">Club admin</option>
            </select>
          </label>
          <label className="field">
            Team (coaches only)
            <select className="input" name="teamId" defaultValue="">
              <option value="">—</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <button className="btn primary" type="submit">Send invitation</button>
        </form>
      </section>

      {/* Club details ---------------------------------------------------------------- */}
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Logo</h2>
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
          <ClubCrest club={club} size={80} />
          <form action={uploadLogoAction} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
            <input type="hidden" name="clubId" value={club.id} />
            <label className="field">
              PNG, JPG or WebP, up to 1 MB (square works best)
              <input className="input" type="file" name="logo" accept="image/png,image/jpeg,image/webp" required />
            </label>
            <button className="btn primary" type="submit">{club.logo_url ? "Replace logo" : "Upload logo"}</button>
          </form>
          {club.logo_url && (
            <form action={removeLogoAction}>
              <input type="hidden" name="clubId" value={club.id} />
              <button className="btn" type="submit">Remove</button>
            </form>
          )}
        </div>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
          Shown on this page, on the club admin and coach panels. Without a logo the crest shows the club initials.
        </p>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Club details</h2>
        <form action={updateClubAction}>
          <input type="hidden" name="clubId" value={id} />
          <ClubFields club={club} />
          <button className="btn primary" type="submit" style={{ marginTop: 14 }}>Save changes</button>
        </form>
      </section>
    </>
  );
}
