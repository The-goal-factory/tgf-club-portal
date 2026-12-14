import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { SIZE_ORDER } from "@/modules/catalog/admin";
import { getTeam } from "@/modules/clubs/queries";
import { listPlayers, MAX_IMPORT_ROWS, type Player } from "@/modules/roster/roster";
import { addPlayerAction, importPlayersAction, removePlayerAction, updatePlayerAction } from "./actions";

function SizeSelect({ name, label, value }: { name: string; label: string; value?: string | null }) {
  return (
    <label className="field">
      {label}
      <select className="input" name={name} defaultValue={value ?? ""}>
        <option value="">—</option>
        {SIZE_ORDER.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
    </label>
  );
}

function PlayerFields({ p }: { p?: Player }) {
  return (
    <>
      <label className="field">
        First name
        <input className="input" name="firstName" required maxLength={60} defaultValue={p?.first_name} />
      </label>
      <label className="field">
        Last name
        <input className="input" name="lastName" required maxLength={60} defaultValue={p?.last_name} />
      </label>
      <label className="field">
        Number
        <input className="input" name="jerseyNumber" type="number" min="0" max="999" defaultValue={p?.jersey_number ?? ""} />
      </label>
      <SizeSelect name="jerseySize" label="Jersey" value={p?.jersey_size} />
      <SizeSelect name="shortsSize" label="Shorts" value={p?.shorts_size} />
      <SizeSelect name="socksSize" label="Socks" value={p?.socks_size} />
    </>
  );
}

export default async function RosterPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; count?: string }>;
}) {
  const session = await requireRole("coach");
  if (!session.teamId) return <div className="card">Your account is not assigned to a team yet.</div>;
  const { ok, error, count } = await searchParams;
  const [team, players] = await Promise.all([getTeam(session.teamId), listPlayers(session.teamId)]);
  const missingSizes = players.filter((p) => !p.jersey_size || !p.shorts_size || !p.socks_size).length;

  return (
    <>
      <div>
        <p className="eyebrow">{team?.name} · {players.length} players</p>
        <h1>Team Roster</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          Saved sizes fill in new orders automatically. Only you and your club can see this list.
        </p>
      </div>

      <Notice ok={ok} error={error} count={count} />
      {missingSizes > 0 && (
        <p className="muted">{missingSizes} {missingSizes === 1 ? "player is" : "players are"} missing a size.</p>
      )}

      <section className="card">
        {players.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No players yet. Add them one by one or import a CSV below.</p>
        ) : (
          <div className="tblwrap">
            <table>
              <thead>
                <tr><th>#</th><th>Player</th><th>Jersey</th><th>Shorts</th><th>Socks</th><th></th></tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.jersey_number ?? "—"}</b></td>
                    <td>{p.first_name} {p.last_name}</td>
                    <td>{p.jersey_size ?? "—"}</td>
                    <td>{p.shorts_size ?? "—"}</td>
                    <td>{p.socks_size ?? "—"}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <details style={{ display: "inline-block" }}>
                        <summary className="btn">Edit</summary>
                        <form action={updatePlayerAction} style={{ display: "grid", gap: 10, marginTop: 10, minWidth: 240 }}>
                          <input type="hidden" name="playerId" value={p.id} />
                          <PlayerFields p={p} />
                          <button className="btn primary" type="submit">Save</button>
                        </form>
                      </details>{" "}
                      <details style={{ display: "inline-block" }}>
                        <summary className="btn">Remove</summary>
                        <form action={removePlayerAction} style={{ marginTop: 10 }}>
                          <input type="hidden" name="playerId" value={p.id} />
                          <p className="muted" style={{ margin: "0 0 8px" }}>Remove {p.first_name} from the roster?</p>
                          <button className="btn" type="submit">Yes, remove</button>
                        </form>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Add a player</h2>
        <form action={addPlayerAction} style={{ display: "grid", gap: 14 }}>
          <div className="grid" style={{ alignItems: "end" }}>
            <PlayerFields />
          </div>
          <div>
            <button className="btn primary" type="submit">Add player</button>
          </div>
        </form>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Import from Excel or CSV</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Download the <a href="/roster-template.csv" download>roster template</a>, fill one player per row and upload it.
          From Excel use File → Save As → CSV. Up to {MAX_IMPORT_ROWS} players at a time. If any row has a problem,
          nothing is imported and you&apos;ll see which rows to fix.
        </p>
        <p className="muted" style={{ fontSize: 13 }}>
          Sizes: {SIZE_ORDER.join(", ")}.
        </p>
        <form action={importPlayersAction} style={{ display: "grid", gap: 12 }}>
          <label className="field">
            CSV file
            <input className="input" type="file" name="file" accept=".csv,text/csv" />
          </label>
          <details>
            <summary className="muted" style={{ cursor: "pointer" }}>Or paste the rows instead</summary>
            <textarea
              className="input"
              name="pasted"
              rows={6}
              style={{ width: "100%", marginTop: 8, fontFamily: "monospace" }}
              placeholder={"First name,Last name,Number,Jersey size,Shorts size,Socks size\nAlex,Sample,7,YM,YM,YM"}
            />
          </details>
          <div>
            <button className="btn primary" type="submit">Import players</button>
          </div>
        </form>
      </section>
    </>
  );
}
