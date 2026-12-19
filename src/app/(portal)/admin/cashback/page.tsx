import { ClubCrest } from "@/components/ClubCrest";
import { Notice } from "@/components/Notice";
import { SpendBars, money } from "@/components/SpendBars";
import { requireRole } from "@/modules/auth/session";
import { getClubSpend } from "@/modules/analytics/spend";
import { setCashbackAction } from "./actions";

export default async function CashbackPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await requireRole("tgf_admin");
  const { ok, error } = await searchParams;
  const clubs = await getClubSpend();
  const total = clubs.reduce((s, c) => s + c.total, 0);
  const owed = clubs.reduce((s, c) => s + c.cashback, 0);
  const pipeline = clubs.reduce((s, c) => s + c.pipeline, 0);

  return (
    <>
      <div>
        <p className="eyebrow">Current season</p>
        <h1>Cashback &amp; purchases</h1>
        <p className="muted">
          Approved team orders count toward each club&apos;s season cashback. Orders still in review or awaiting
          payment show as in progress. Parent orders from the store are listed apart.
        </p>
      </div>
      <Notice ok={ok} error={error} />

      <div className="grid">
        <div className="card stat"><div className="n">{money(total)}</div><span className="muted">Team purchases this season</span></div>
        <div className="card stat"><div className="n">{money(owed)}</div><span className="muted">Cashback earned by clubs</span></div>
        <div className="card stat"><div className="n">{money(pipeline)}</div><span className="muted">In progress (not counted yet)</span></div>
      </div>

      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Club</th><th>Season</th><th className="r">Purchases</th><th className="r">In progress</th>
              <th className="r">Parent orders</th><th>Cashback rate</th><th className="r">Cashback earned</th>
            </tr>
          </thead>
          <tbody>
            {clubs.map((c) => (
              <tr key={c.club.id}>
                <td>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <ClubCrest club={c.club} size={32} />
                    <b>{c.club.name}</b>
                  </div>
                </td>
                <td>{c.season?.name ?? "—"}</td>
                <td className="r">{money(c.total)}<br /><small className="muted">{c.orders} orders</small></td>
                <td className="r">{money(c.pipeline)}</td>
                <td className="r">{money(c.parentTotal)}<br /><small className="muted">{c.parentOrders} orders</small></td>
                <td>
                  <form action={setCashbackAction} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="hidden" name="clubId" value={c.club.id} />
                    <input className="input" name="percent" type="number" min={0} max={50} step={0.5}
                      defaultValue={c.cashbackPercent} style={{ width: 80 }} aria-label={`Cashback % for ${c.club.name}`} />
                    <span>%</span>
                    <button className="btn" type="submit">Save</button>
                  </form>
                </td>
                <td className="r"><b>{money(c.cashback)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p className="eyebrow">Purchases by team</p>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))" }}>
          {clubs.map((c) => (
            <div className="card" key={c.club.id} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <ClubCrest club={c.club} size={36} />
                <div><b>{c.club.name}</b><br /><small className="muted">{money(c.total)} · cashback {money(c.cashback)} ({c.cashbackPercent}%)</small></div>
              </div>
              <SpendBars teams={c.teams} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
