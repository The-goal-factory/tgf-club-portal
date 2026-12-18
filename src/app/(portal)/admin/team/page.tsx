import { Notice } from "@/components/Notice";
import { listTgfAdmins } from "@/modules/auth/invitations";
import { requireRole } from "@/modules/auth/session";
import { inviteTgfAdminAction, removeTgfAdminAction } from "./actions";

const day = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;

export default async function TgfTeamPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireRole("tgf_admin");
  const { ok, error } = await searchParams;
  const admins = await listTgfAdmins(session);

  return (
    <>
      <div>
        <p className="eyebrow">Portal administrators</p>
        <h1>TGF Team</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          TGF admins see every club and order, set prices and approve orders. Only add The Goal Factory staff.
          Club admins and coaches are invited from <a href="/admin/clubs">Clubs &amp; Teams</a>.
        </p>
      </div>

      <Notice ok={ok} error={error} />

      <section className="card">
        <div className="tblwrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {admins.map((a) => (
                <tr key={a.id}>
                  <td>{a.fullName || "—"}{a.isYou && <span className="muted"> (you)</span>}</td>
                  <td>{a.email}</td>
                  <td>{a.lastSignIn ? `Active · last sign-in ${day(a.lastSignIn)}` : "Invited · hasn't signed in yet"}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {!a.isYou && (
                      <details style={{ display: "inline-block" }}>
                        <summary className="btn">Remove</summary>
                        <form action={removeTgfAdminAction} style={{ marginTop: 8 }}>
                          <input type="hidden" name="userId" value={a.id} />
                          <p className="muted" style={{ margin: "0 0 8px" }}>Remove admin access for {a.email}?</p>
                          <button className="btn" type="submit">Yes, remove</button>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Add a TGF admin</h2>
        <form action={inviteTgfAdminAction} style={{ display: "grid", gap: 14 }}>
          <div className="grid" style={{ alignItems: "end" }}>
            <label className="field">
              Full name
              <input className="input" name="fullName" required minLength={2} maxLength={120} />
            </label>
            <label className="field">
              Email
              <input className="input" name="email" type="email" required />
            </label>
          </div>
          <div>
            <button className="btn primary" type="submit">Send invitation</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            They get an email to create their password. If they already have a portal account, they become an admin right away.
          </p>
        </form>
      </section>
    </>
  );
}
