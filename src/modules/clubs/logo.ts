import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Club logos, kept in the public "club-logos" Storage bucket (migration 20261218000001).
 * Uploads use the signed-in TGF admin's client: Storage policies only let TGF admins write.
 * The public URL is saved on clubs.logo_url and shown on every panel for that club.
 */

export const LOGO_MAX_BYTES = 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

type Result = { ok: true } | { ok: false; error: string };

export async function uploadClubLogo(clubId: string, file: File | null): Promise<Result> {
  if (!z.string().uuid().safeParse(clubId).success) return { ok: false, error: "Club not found" };
  if (!file || file.size === 0) return { ok: false, error: "Choose an image first" };
  const ext = TYPES[file.type];
  if (!ext) return { ok: false, error: "Use a PNG, JPG or WebP image" };
  if (file.size > LOGO_MAX_BYTES) return { ok: false, error: "The logo must be 1 MB or smaller" };

  const supabase = await createClient();
  // A new name each time, so browsers never show a cached old logo.
  const path = `${clubId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("club-logos")
    .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (error) return { ok: false, error: "Could not upload the logo" };

  const { data } = supabase.storage.from("club-logos").getPublicUrl(path);
  const { data: club } = await supabase.from("clubs").select("logo_url").eq("id", clubId).maybeSingle();
  const { data: saved, error: saveErr } = await supabase
    .from("clubs")
    .update({ logo_url: data.publicUrl })
    .eq("id", clubId)
    .select("id");
  if (saveErr || !saved?.length) {
    await supabase.storage.from("club-logos").remove([path]);
    return { ok: false, error: "Could not save the logo" };
  }
  await removeStoredLogo(club?.logo_url ?? null);
  return { ok: true };
}

export async function removeClubLogo(clubId: string): Promise<Result> {
  if (!z.string().uuid().safeParse(clubId).success) return { ok: false, error: "Club not found" };
  const supabase = await createClient();
  const { data: club } = await supabase.from("clubs").select("logo_url").eq("id", clubId).maybeSingle();
  const { data, error } = await supabase.from("clubs").update({ logo_url: null }).eq("id", clubId).select("id");
  if (error || !data?.length) return { ok: false, error: "Could not remove the logo" };
  await removeStoredLogo(club?.logo_url ?? null);
  return { ok: true };
}

/** Deletes the previous file when it lives in our bucket (best effort). */
async function removeStoredLogo(url: string | null) {
  const marker = "/storage/v1/object/public/club-logos/";
  if (!url || !url.includes(marker)) return;
  const supabase = await createClient();
  await supabase.storage.from("club-logos").remove([url.split(marker)[1]]);
}
