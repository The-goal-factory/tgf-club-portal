import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { createClient } from "@/lib/supabase/server";
import { assignStoreSaleAction, dismissStoreSaleAction } from "./actions";

type Sale = {
  id: string;
  club_id: string;
  order_name: string | null;
  product_title: string;
  quantity: number;
  number_text: string | null;
  name_text: string | null;
  team_text: string | null;
  sizes: string | null;
  reason: string | null;
  state: string;
  ordered_at: string | null;
  club: { name: string } | null;
  player: { first_name: string; last_name: string; jersey_number: number | null } | null;
};

const when = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");

export default async function StoreReviewPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireRole("tgf_admin");
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const cols = "id, club_id, order_name, product_title, quantity, number_text, name_text, team_text, sizes, reason, state, ordered_at, club:clubs(name), player:players(first_name, last_name, jersey_number)";
  const [{ data: review }, { data: recent }] = await Promise.all([
    supabase.from("store_sale_players").select(cols).eq("state", "review").order("ordered_at", { ascending: false }).limit(200),
    supabase.from("store_sale_players").select(cols).eq("matched_by", "manual").order("assigned_at", { ascending: false }).limit(20),
  ]);
  const toReview = (review ?? []) as unknown as Sale[];
  const clubIds = [...new Set(toReview.map((s) => s.club_id))];
  const { data: players } = clubIds.length
    ? await supabase
        .from("players")
        .select("id, first_name, last_name, jersey_number, team:teams!inner(name, club_id)")
        .in("team.club_id", clubIds)
        .eq("active", true)
        .order("jersey_number", { nullsFirst: false })
    : { data: [] };
  type P = { id: string; first_name: string; last_name: string; jersey_number: number | null; team: { name: string; club_id: string } };
  const byClub = new Map<string, P[]>();
  for (const p of (players ?? []) as unknown as P[]) byClub.set(p.team.club_id, [...(byClub.get(p.team.club_id) ?? []), p]);

  return (
    <>
      <div>
        <p className="eyebrow">Store purchases</p>
        <h1>Store review</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          Club items bought in the Shopify store are linked to the roster by the jersey number, the name and the team
          typed in the product page. The ones below could not be linked with certainty: pick the player, or mark it as
          not a player item. Your choice is kept if the order changes later.
        </p>
      </div>
      <Notice ok={ok} error={error} />

      <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <p className="eyebrow" style={{ margin: 0 }}>To review · {toReview.length}</p>
        {toReview.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing to review. Every store purchase with player details is linked.</p>}
        {toReview.length > 0 && (
          <div className="tblwrap"><table>
            <thead><tr><th>Order</th><th>Club</th><th>Item</th><th>Typed in the store</th><th>Why</th><th>Player</th></tr></thead>
            <tbody>
              {toReview.map((s) => (
                <tr key={s.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{s.order_name}<br /><small className="muted">{when(s.ordered_at)}</small></td>
                  <td>{s.club?.name}</td>
                  <td style={{ fontSize: 13 }}>{s.product_title} ×{s.quantity}{s.sizes && <div className="muted">{s.sizes}</div>}</td>
                  <td style={{ fontSize: 13 }}>
                    {s.number_text ? `#${s.number_text}` : "No number"}
                    {s.name_text && <div>{s.name_text}</div>}
                    {s.team_text && <div className="muted">Team: {s.team_text}</div>}
                  </td>
                  <td className="muted" style={{ fontSize: 13 }}>{s.reason}</td>
                  <td style={{ minWidth: 260 }}>
                    <form action={assignStoreSaleAction} style={{ display: "flex", gap: 6 }}>
                      <input type="hidden" name="saleId" value={s.id} />
                      <select className="input" name="playerId" required defaultValue="" aria-label="Player">
                        <option value="" disabled>Pick a player…</option>
                        {(byClub.get(s.club_id) ?? []).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.team.name} · #{p.jersey_number ?? "—"} {p.first_name} {p.last_name}
                          </option>
                        ))}
                      </select>
                      <button className="btn primary" type="submit">Link</button>
                    </form>
                    <form action={dismissStoreSaleAction} style={{ marginTop: 6 }}>
                      <input type="hidden" name="saleId" value={s.id} />
                      <button className="btn" type="submit" style={{ minHeight: 30, fontSize: 12 }}>Not a player item</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>

      {(recent ?? []).length > 0 && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p className="eyebrow" style={{ margin: 0 }}>Linked by hand · last 20</p>
          <div className="tblwrap"><table><tbody>
            {((recent ?? []) as unknown as Sale[]).map((s) => (
              <tr key={s.id}>
                <td>{s.order_name}</td>
                <td>{s.club?.name}</td>
                <td style={{ fontSize: 13 }}>{s.product_title} ×{s.quantity}</td>
                <td>{s.state === "dismissed" ? <span className="muted">Not a player item</span> : s.player ? `#${s.player.jersey_number ?? "—"} ${s.player.first_name} ${s.player.last_name}` : "—"}</td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
      )}
    </>
  );
}
