import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Club catalog managed by TGF (Phase 4).
 *
 * Until the Shopify app is installed, TGF adds each club's exclusive products here by hand:
 * a product, one variant per size and the club's catalog item with its price and approved sizes.
 * Products carry the club tag (club:<slug>) so they can be matched to Shopify later (Phase 8).
 * Row level security applies: only TGF admins can write these tables.
 */

export type Result = { ok: true } | { ok: false; error: string };

/** Sizes in the order they appear on order forms. */
export const SIZE_ORDER = ["YXS", "YS", "YM", "YL", "YXL", "AXS", "AS", "AM", "AL", "AXL", "A2XL", "A3XL", "One size"];

export const UNIFORM_TYPES = ["home", "away", "training", "other"] as const;
export type UniformType = (typeof UNIFORM_TYPES)[number];

/** Jersey version for the factory. The fan version never takes a name or number. */
export const VERSIONS = ["player", "fan"] as const;
export type Version = (typeof VERSIONS)[number];

const money = z.coerce.number().min(0, "Prices can't be negative").max(10000);

export const NewItemSchema = z.object({
  clubId: z.string().uuid(),
  teamId: z.string().uuid().nullable(),
  title: z.string().trim().min(2, "Product name is too short").max(120),
  productType: z.string().trim().max(40).transform((v) => (v === "" ? null : v)),
  uniformType: z.enum(UNIFORM_TYPES).nullable(),
  sizes: z.array(z.enum(SIZE_ORDER as [string, ...string[]])).min(1, "Choose at least one size"),
  basePrice: money,
  clubPrice: money,
  personalizable: z.boolean(),
  version: z.enum(VERSIONS).nullable(),
});

function firstIssue(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form";
}

export async function addCatalogItem(raw: unknown): Promise<Result> {
  const parsed = NewItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();

  const { data: club } = await supabase.from("clubs").select("shopify_tag").eq("id", v.clubId).maybeSingle();
  if (!club) return { ok: false, error: "Unknown club" };
  if (v.teamId) {
    const { data: team } = await supabase.from("teams").select("club_id").eq("id", v.teamId).maybeSingle();
    if (!team || team.club_id !== v.clubId) return { ok: false, error: "That team is not in this club" };
  }

  const { data: product, error: pErr } = await supabase
    .from("products")
    .insert({ title: v.title, product_type: v.productType, tags: club.shopify_tag ? [club.shopify_tag] : [] })
    .select("id")
    .single();
  if (pErr || !product) return { ok: false, error: "Could not create the product" };

  // If anything below fails, remove the product (cascades to variants and catalog rows).
  const undo = async (error: string): Promise<Result> => {
    await supabase.from("products").delete().eq("id", product.id);
    return { ok: false, error };
  };

  const sizes = SIZE_ORDER.filter((s) => v.sizes.includes(s));
  const { data: variants, error: vErr } = await supabase
    .from("product_variants")
    .insert(sizes.map((size) => ({ product_id: product.id, size, title: size, base_price: v.basePrice })))
    .select("id");
  if (vErr || !variants?.length) return undo("Could not create the sizes");

  const { data: item, error: iErr } = await supabase
    .from("club_catalog_items")
    .insert({
      club_id: v.clubId,
      team_id: v.teamId,
      product_id: product.id,
      club_price: v.clubPrice,
      uniform_type: v.uniformType,
      version: v.version,
      personalizable: v.version === "fan" ? false : v.personalizable,
    })
    .select("id")
    .single();
  if (iErr || !item) return undo("Could not add the product to the club");

  const { error: cvErr } = await supabase
    .from("club_catalog_variants")
    .insert(variants.map((x) => ({ catalog_item_id: item.id, variant_id: x.id })));
  if (cvErr) return undo("Could not approve the sizes");

  return { ok: true };
}

export const UpdateItemSchema = z.object({
  itemId: z.string().uuid(),
  clubPrice: money,
  active: z.boolean(),
  personalizable: z.boolean(),
  uniformType: z.enum(UNIFORM_TYPES).nullable(),
  version: z.enum(VERSIONS).nullable(),
  variantIds: z.array(z.string().uuid()).min(1, "Keep at least one size approved"),
});

/** Changes the club price, visibility and approved sizes. The order lines keep their own copied price. */
export async function updateCatalogItem(raw: unknown): Promise<Result> {
  const parsed = UpdateItemSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();

  const { data: item } = await supabase.from("club_catalog_items").select("id, product_id").eq("id", v.itemId).maybeSingle();
  if (!item) return { ok: false, error: "Unknown product" };

  // Approved sizes must belong to this product.
  const { data: valid } = await supabase
    .from("product_variants")
    .select("id")
    .eq("product_id", item.product_id)
    .in("id", v.variantIds);
  if ((valid ?? []).length !== v.variantIds.length) return { ok: false, error: "Those sizes don't belong to this product" };

  const { error: uErr } = await supabase
    .from("club_catalog_items")
    .update({
      club_price: v.clubPrice,
      active: v.active,
      personalizable: v.version === "fan" ? false : v.personalizable,
      uniform_type: v.uniformType,
      version: v.version,
    })
    .eq("id", v.itemId);
  if (uErr) return { ok: false, error: "Could not save the product" };

  const { error: dErr } = await supabase.from("club_catalog_variants").delete().eq("catalog_item_id", v.itemId);
  if (dErr) return { ok: false, error: "Could not update the sizes" };
  const { error: iErr } = await supabase
    .from("club_catalog_variants")
    .insert(v.variantIds.map((id) => ({ catalog_item_id: v.itemId, variant_id: id })));
  if (iErr) return { ok: false, error: "Could not update the sizes" };

  return { ok: true };
}

// ---- Reads ---------------------------------------------------------------------------

export type CatalogRow = {
  id: string;
  team_id: string | null;
  club_price: number;
  uniform_type: UniformType | null;
  personalizable: boolean;
  version: Version | null;
  active: boolean;
  product: {
    id: string;
    title: string;
    product_type: string | null;
    shopify_product_id: number | null;
    image_url: string | null;
    variants: { id: string; size: string | null; base_price: number | null; deleted_at: string | null }[];
  } | null;
  approved: { variant_id: string }[];
};

export async function listClubCatalog(clubId: string): Promise<CatalogRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("club_catalog_items")
    .select(
      "id, team_id, club_price, uniform_type, personalizable, version, active, " +
        "product:products(id, title, product_type, shopify_product_id, image_url, variants:product_variants(id, size, base_price, deleted_at)), " +
        "approved:club_catalog_variants(variant_id)",
    )
    .eq("club_id", clubId);
  if (error) throw error;
  const rows = (data ?? []) as unknown as CatalogRow[];
  const order = (s: string | null) => (s ? SIZE_ORDER.indexOf(s) : 99);
  for (const r of rows) r.product?.variants.sort((a, b) => order(a.size) - order(b.size));
  return rows.sort((a, b) => (a.product?.title ?? "").localeCompare(b.product?.title ?? ""));
}
