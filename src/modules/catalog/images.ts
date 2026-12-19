import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Product images, kept in the public "product-images" Storage bucket (migration
 * 20261219000001). Only TGF admins can write (Storage policies and products RLS).
 * The public URL is saved on products.image_url; clubs see it in their catalog and orders.
 */

export const IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const BUCKET = "product-images";
const MARKER = `/storage/v1/object/public/${BUCKET}/`;

type Result = { ok: true } | { ok: false; error: string };

export async function uploadProductImage(productId: string, file: File | null): Promise<Result> {
  if (!z.string().uuid().safeParse(productId).success) return { ok: false, error: "Product not found" };
  if (!file || file.size === 0) return { ok: false, error: "Choose an image first" };
  const ext = TYPES[file.type];
  if (!ext) return { ok: false, error: "Use a PNG, JPG or WebP image" };
  if (file.size > IMAGE_MAX_BYTES) return { ok: false, error: "The image must be 2 MB or smaller" };

  const supabase = await createClient();
  const path = `${productId}/image-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) return { ok: false, error: "Could not upload the image" };

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  const { data: before } = await supabase.from("products").select("image_url").eq("id", productId).maybeSingle();
  const { data: saved, error: saveErr } = await supabase.from("products").update({ image_url: data.publicUrl }).eq("id", productId).select("id");
  if (saveErr || !saved?.length) {
    await supabase.storage.from(BUCKET).remove([path]);
    return { ok: false, error: "Could not save the image" };
  }
  await removeStored(before?.image_url ?? null);
  return { ok: true };
}

export async function removeProductImage(productId: string): Promise<Result> {
  if (!z.string().uuid().safeParse(productId).success) return { ok: false, error: "Product not found" };
  const supabase = await createClient();
  const { data: before } = await supabase.from("products").select("image_url").eq("id", productId).maybeSingle();
  const { data, error } = await supabase.from("products").update({ image_url: null }).eq("id", productId).select("id");
  if (error || !data?.length) return { ok: false, error: "Could not remove the image" };
  await removeStored(before?.image_url ?? null);
  return { ok: true };
}

async function removeStored(url: string | null) {
  if (!url || !url.includes(MARKER)) return; // images from Shopify are not ours to delete
  const supabase = await createClient();
  await supabase.storage.from(BUCKET).remove([url.split(MARKER)[1]]);
}
