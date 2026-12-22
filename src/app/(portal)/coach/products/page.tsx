import { requireWorkspace } from "@/modules/auth/workspace";
import { createClient } from "@/lib/supabase/server";

type Item = {
  id: string;
  club_price?: number;
  product: { title: string; product_type: string | null; image_url: string | null } | null;
  variants: { variant: { size: string | null } | null }[];
};

export default async function ClubProducts() {
  const { clubId, isClubAdmin } = await requireWorkspace();
  // Coaches see the products and sizes, never the prices (not even fetched for them).
  const showPrices = isClubAdmin;
  const supabase = await createClient();
  const { data } = await supabase
    .from("club_catalog_items")
    .select(
      `id,${showPrices ? " club_price," : ""} product:products(title, product_type, image_url), variants:club_catalog_variants(variant:product_variants(size))`,
    )
    .eq("club_id", clubId)
    .eq("active", true);
  const items = (data ?? []) as unknown as Item[];

  return (
    <>
      <div>
        <p className="eyebrow">Private catalog</p>
        <h1>Club Products</h1>
        <p className="muted" style={{ marginTop: 4 }}>
          {showPrices ? "Your club's exclusive kit at your partner prices." : "Your club's exclusive kit and the sizes available."}
        </p>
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
            {showPrices && (
              <span style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700 }}>
                ${Number(i.club_price).toFixed(2)}
              </span>
            )}
            <span className="muted" style={{ fontSize: 13 }}>
              {i.variants.map((v) => v.variant?.size).filter(Boolean).join(" · ")}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
