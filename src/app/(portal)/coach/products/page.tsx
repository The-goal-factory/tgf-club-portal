import { requireRole } from "@/modules/auth/session";
import { createClient } from "@/lib/supabase/server";

type Item = {
  id: string;
  club_price: number;
  product: { title: string; product_type: string | null; image_url: string | null } | null;
  variants: { variant: { size: string | null } | null }[];
};

export default async function ClubProducts() {
  const session = await requireRole("coach", "club_admin");
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_catalog_items")
    .select("id, club_price, product:products(title, product_type, image_url), variants:club_catalog_variants(variant:product_variants(size))")
    .eq("club_id", session.clubId ?? "")
    .eq("active", true);
  const items = (data ?? []) as unknown as Item[];

  return (
    <>
      <div>
        <p className="eyebrow">Private catalog</p>
        <h1>Club Products</h1>
        <p className="muted" style={{ marginTop: 4 }}>Your club&apos;s exclusive kit at your partner prices.</p>
      </div>
      <div className="grid">
        {items.map((i) => (
          <div key={i.id} className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {i.product?.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={i.product.image_url} alt={i.product.title} className="thumb" />
            )}
            <span className="eyebrow">{i.product?.product_type}</span>
            <b>{i.product?.title}</b>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700 }}>
              ${Number(i.club_price).toFixed(2)}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>
              {i.variants.map((v) => v.variant?.size).filter(Boolean).join(" · ")}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
