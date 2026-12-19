import Link from "next/link";
import { Notice } from "@/components/Notice";
import { requireRole } from "@/modules/auth/session";
import { listClubCatalog, SIZE_ORDER, UNIFORM_TYPES, VERSIONS } from "@/modules/catalog/admin";
import { listClubs, listTeams } from "@/modules/clubs/queries";
import { addCatalogItemAction, removeProductImageAction, updateCatalogItemAction, uploadProductImageAction } from "./actions";

const UNIFORM_LABEL: Record<string, string> = { home: "Home", away: "Away", training: "Training", other: "Other" };
const VERSION_LABEL: Record<string, string> = { player: "Player version", fan: "Fan version" };
const DEFAULT_SIZES = ["YS", "YM", "YL", "AS", "AM", "AL", "AXL"];
const money = (n: number | null | undefined) => (n == null ? "—" : `$${Number(n).toFixed(2)}`);

export default async function AdminCatalog({
  searchParams,
}: {
  searchParams: Promise<{ club?: string; ok?: string; error?: string }>;
}) {
  await requireRole("tgf_admin");
  const { club: clubParam, ok, error } = await searchParams;
  const clubs = await listClubs();
  const club = clubs.find((c) => c.id === clubParam) ?? clubs[0];

  if (!club) {
    return (
      <>
        <h1>Products & Prices</h1>
        <p className="muted">
          Create a club first in <Link href="/admin/clubs">Clubs & Teams</Link>.
        </p>
      </>
    );
  }

  const [items, teams] = await Promise.all([listClubCatalog(club.id), listTeams(club.id)]);
  const teamName = (id: string | null) => (id ? teams.find((t) => t.id === id)?.name ?? "—" : "Whole club");

  return (
    <>
      <div>
        <p className="eyebrow">Club catalog · {club.shopify_tag}</p>
        <h1>Products & Prices</h1>
      </div>

      <nav className="grid" aria-label="Clubs" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, max-content))" }}>
        {clubs.map((c) => (
          <Link
            key={c.id}
            href={`/admin/catalog?club=${c.id}`}
            className={c.id === club.id ? "btn primary" : "btn"}
            aria-current={c.id === club.id ? "page" : undefined}
          >
            {c.name}
          </Link>
        ))}
      </nav>

      <Notice ok={ok} error={error} />

      <section className="card">
        <h2 style={{ marginTop: 0 }}>{club.name} · {items.length} products</h2>
        <p className="muted" style={{ marginTop: -4, fontSize: 14 }}>
          <b>Store price</b> is the public price in the club&apos;s Shopify store (what parents pay).{" "}
          <b>Club price</b> is the partner price this club pays on team orders in the portal.
        </p>
        {items.length === 0 ? (
          <p className="muted">No products yet. Add the club&apos;s exclusive kit below.</p>
        ) : (
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th><th>Uniform</th><th>For</th><th title="Public price in the Shopify store">Store price</th><th title="What this club pays on team orders">Club price</th><th>Sizes</th><th>Status</th><th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const variants = (i.product?.variants ?? []).filter((v) => !v.deleted_at);
                  const approved = new Set(i.approved.map((a) => a.variant_id));
                  return (
                    <tr key={i.id}>
                      <td>
                        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        {i.product?.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={i.product.image_url} alt="" style={{ width: 44, height: 44, objectFit: "contain", background: "#fff", borderRadius: 6, flex: "none" }} />
                        ) : (
                          <span style={{ width: 44, height: 44, borderRadius: 6, border: "1px dashed var(--line)", flex: "none" }} aria-hidden />
                        )}
                        <div>
                        <b>{i.product?.title}</b>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {i.product?.product_type ?? ""}
                          {i.version ? ` · ${VERSION_LABEL[i.version]}` : ""}
                          {i.personalizable ? " · Name & number" : ""}
                          {i.product?.shopify_product_id ? " · Shopify" : " · Not linked to Shopify yet"}
                        </div>
                        </div>
                        </div>
                      </td>
                      <td>{i.uniform_type ? UNIFORM_LABEL[i.uniform_type] : "—"}</td>
                      <td>{teamName(i.team_id)}</td>
                      <td>{money(variants[0]?.base_price)}</td>
                      <td><b>{money(i.club_price)}</b></td>
                      <td style={{ fontSize: 13 }}>{variants.filter((v) => approved.has(v.id)).map((v) => v.size).join(" · ")}</td>
                      <td>{i.active ? "Visible" : "Hidden"}</td>
                      <td>
                        <details>
                          <summary className="btn">Edit</summary>
                          <form action={updateCatalogItemAction} style={{ display: "grid", gap: 10, marginTop: 10, minWidth: 260 }}>
                            <input type="hidden" name="clubId" value={club.id} />
                            <input type="hidden" name="itemId" value={i.id} />
                            <label className="field">
                              Club price (USD)
                              <input className="input" name="clubPrice" type="number" min="0" step="0.01" required defaultValue={i.club_price} />
                            </label>
                            <label className="field">
                              Uniform
                              <select className="input" name="uniformType" defaultValue={i.uniform_type ?? ""}>
                                <option value="">—</option>
                                {UNIFORM_TYPES.map((u) => (
                                  <option key={u} value={u}>{UNIFORM_LABEL[u]}</option>
                                ))}
                              </select>
                            </label>
                            <label className="field">
                              Version
                              <select className="input" name="version" defaultValue={i.version ?? ""}>
                                <option value="">—</option>
                                {VERSIONS.map((v) => (
                                  <option key={v} value={v}>{VERSION_LABEL[v]}</option>
                                ))}
                              </select>
                            </label>
                            <fieldset className="field" style={{ border: 0, padding: 0 }}>
                              Approved sizes
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                {variants.map((v) => (
                                  <label key={v.id} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                    <input type="checkbox" name="variantIds" value={v.id} defaultChecked={approved.has(v.id)} />
                                    {v.size}
                                  </label>
                                ))}
                              </div>
                            </fieldset>
                            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input type="checkbox" name="personalizable" defaultChecked={i.personalizable} /> Takes name and number (never on fan version)
                            </label>
                            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input type="checkbox" name="active" defaultChecked={i.active} /> Visible to the club
                            </label>
                            <button className="btn primary" type="submit">Save</button>
                          </form>
                          <form action={uploadProductImageAction} style={{ display: "grid", gap: 8, marginTop: 14, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                            <input type="hidden" name="clubId" value={club.id} />
                            <input type="hidden" name="productId" value={i.product?.id ?? ""} />
                            <label className="field">
                              Product image (PNG, JPG or WebP, up to 2 MB)
                              <input className="input" type="file" name="image" accept="image/png,image/jpeg,image/webp" required />
                            </label>
                            <button className="btn" type="submit">{i.product?.image_url ? "Replace image" : "Upload image"}</button>
                          </form>
                          {i.product?.image_url && (
                            <form action={removeProductImageAction} style={{ marginTop: 8 }}>
                              <input type="hidden" name="clubId" value={club.id} />
                              <input type="hidden" name="productId" value={i.product.id} />
                              <button className="btn" type="submit">Remove image</button>
                            </form>
                          )}
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Add a product to {club.name}</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Only the club&apos;s exclusive items. It gets the tag {club.shopify_tag} so it can be linked to Shopify later.
        </p>
        <form action={addCatalogItemAction} style={{ display: "grid", gap: 14 }}>
          <input type="hidden" name="clubId" value={club.id} />
          <div className="grid" style={{ alignItems: "end" }}>
            <label className="field">
              Product name
              <input className="input" name="title" required minLength={2} maxLength={120} placeholder={`${club.name} Home Jersey`} />
            </label>
            <label className="field">
              Type
              <input className="input" name="productType" maxLength={40} placeholder="Jersey" />
            </label>
            <label className="field">
              Uniform
              <select className="input" name="uniformType" defaultValue="">
                <option value="">—</option>
                {UNIFORM_TYPES.map((u) => (
                  <option key={u} value={u}>{UNIFORM_LABEL[u]}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Version
              <select className="input" name="version" defaultValue="">
                <option value="">—</option>
                {VERSIONS.map((v) => (
                  <option key={v} value={v}>{VERSION_LABEL[v]}</option>
                ))}
              </select>
            </label>
            <label className="field">
              For
              <select className="input" name="teamId" defaultValue="">
                <option value="">Whole club</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>Only {t.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Store price (USD)
              <input className="input" name="basePrice" type="number" min="0" step="0.01" placeholder="45.00" />
            </label>
            <label className="field">
              Club price (USD)
              <input className="input" name="clubPrice" type="number" min="0" step="0.01" required placeholder="38.00" />
            </label>
          </div>
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            Sizes
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              {SIZE_ORDER.map((s) => (
                <label key={s} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="checkbox" name="sizes" value={s} defaultChecked={DEFAULT_SIZES.includes(s)} />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" name="personalizable" defaultChecked /> Takes player name and number (jerseys only; never on fan version or shorts)
          </label>
          <div>
            <button className="btn primary" type="submit">Add product</button>
          </div>
        </form>
      </section>
    </>
  );
}
