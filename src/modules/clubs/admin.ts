import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * TGF admin: create and edit clubs, seasons and teams, and manage who has access.
 *
 * Uses the normal server client, so row level security still applies: only TGF admins have
 * write policies on these tables. The server actions also call requireRole("tgf_admin").
 */

export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const UNIQUE_VIOLATION = "23505";

export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const ClubSchema = z
  .object({
    name: z.string().trim().min(2, "Club name is too short").max(80),
    slug: optionalText(60),
    shortName: z.string().trim().min(1).max(4).transform((v) => v.toUpperCase()),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "Color must look like #B3202A"),
    shopifyTag: optionalText(80),
    contactEmail: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional()
      .refine((v) => !v || z.string().email().safeParse(v).success, "Contact email is not valid"),
    status: z.enum(["active", "inactive"]).default("active"),
    personalizationFee: z.coerce.number().min(0, "The fee can't be negative").max(100).default(0),
  })
  .transform((v) => {
    const slug = v.slug ? slugify(v.slug) : slugify(v.name);
    return { ...v, slug, shopifyTag: v.shopifyTag ?? `club:${slug}` };
  })
  .refine((v) => v.slug.length >= 2, { message: "Club name needs letters or numbers", path: ["name"] })
  .refine((v) => /^club:[a-z0-9-]+$/.test(v.shopifyTag), {
    message: "Shopify tag must look like club:panna-fc",
    path: ["shopifyTag"],
  });

function clubRow(v: z.infer<typeof ClubSchema>) {
  return {
    name: v.name,
    slug: v.slug,
    short_name: v.shortName,
    color: v.color,
    shopify_tag: v.shopifyTag,
    contact_email: v.contactEmail ?? null,
    status: v.status,
    personalization_fee: v.personalizationFee,
  };
}

function friendly(error: { code?: string; message?: string } | null, fallback: string): string {
  if (error?.code === UNIQUE_VIOLATION) {
    if (error.message?.includes("shopify_tag")) return "Another club already uses that Shopify tag";
    if (error.message?.includes("slug")) return "Another club already uses that name or slug";
    return "That already exists";
  }
  return fallback;
}

function firstIssue(e: z.ZodError): string {
  return e.issues[0]?.message ?? "Please check the form";
}

export async function createClub(raw: unknown): Promise<Result<{ id: string }>> {
  const parsed = ClubSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("clubs").insert(clubRow(parsed.data)).select("id").single();
  if (error || !data) return { ok: false, error: friendly(error, "Could not create the club") };
  return { ok: true, data: { id: data.id as string } };
}

export async function updateClub(clubId: string, raw: unknown): Promise<Result> {
  if (!z.string().uuid().safeParse(clubId).success) return { ok: false, error: "Unknown club" };
  const parsed = ClubSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase
    .from("clubs")
    .update({ ...clubRow(parsed.data), updated_at: new Date().toISOString() })
    .eq("id", clubId);
  if (error) return { ok: false, error: friendly(error, "Could not save the club") };
  return { ok: true };
}

const date = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dates must be YYYY-MM-DD");

export const SeasonSchema = z
  .object({
    clubId: z.string().uuid(),
    name: z.string().trim().min(2, "Season name is too short").max(40),
    startsOn: date,
    endsOn: date,
    makeCurrent: z.boolean().default(false),
  })
  .refine((v) => !v.startsOn || !v.endsOn || v.startsOn <= v.endsOn, {
    message: "The season ends before it starts",
    path: ["endsOn"],
  });

/** Only one season per club can be current (unique index), so the old one is switched off first. */
async function clearCurrent(supabase: Awaited<ReturnType<typeof createClient>>, clubId: string) {
  return supabase.from("seasons").update({ is_current: false }).eq("club_id", clubId).eq("is_current", true);
}

export async function createSeason(raw: unknown): Promise<Result> {
  const parsed = SeasonSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  if (v.makeCurrent) {
    const { error } = await clearCurrent(supabase, v.clubId);
    if (error) return { ok: false, error: "Could not update the current season" };
  }
  const { error } = await supabase.from("seasons").insert({
    club_id: v.clubId,
    name: v.name,
    starts_on: v.startsOn ?? null,
    ends_on: v.endsOn ?? null,
    is_current: v.makeCurrent,
  });
  if (error) return { ok: false, error: "Could not create the season" };
  return { ok: true };
}

export async function setCurrentSeason(clubId: string, seasonId: string): Promise<Result> {
  const ids = z.object({ clubId: z.string().uuid(), seasonId: z.string().uuid() }).safeParse({ clubId, seasonId });
  if (!ids.success) return { ok: false, error: "Unknown season" };
  const supabase = await createClient();
  const { data: season } = await supabase.from("seasons").select("club_id").eq("id", seasonId).maybeSingle();
  if (!season || season.club_id !== clubId) return { ok: false, error: "That season is not in this club" };
  const cleared = await clearCurrent(supabase, clubId);
  if (cleared.error) return { ok: false, error: "Could not update the current season" };
  const { error } = await supabase.from("seasons").update({ is_current: true }).eq("id", seasonId);
  if (error) return { ok: false, error: "Could not update the current season" };
  return { ok: true };
}

export const TeamSchema = z.object({
  clubId: z.string().uuid(),
  seasonId: z.string().uuid().nullable(),
  name: z.string().trim().min(2, "Team name is too short").max(60),
  ageGroup: optionalText(10),
  gender: z.enum(["boys", "girls", "coed"]).nullable(),
});

export async function createTeam(raw: unknown): Promise<Result> {
  const parsed = TeamSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  if (v.seasonId) {
    const { data: season } = await supabase.from("seasons").select("club_id").eq("id", v.seasonId).maybeSingle();
    if (!season || season.club_id !== v.clubId) return { ok: false, error: "That season is not in this club" };
  }
  const { error } = await supabase.from("teams").insert({
    club_id: v.clubId,
    season_id: v.seasonId,
    name: v.name,
    age_group: v.ageGroup ?? null,
    gender: v.gender,
  });
  if (error) return { ok: false, error: "Could not create the team" };
  return { ok: true };
}

/** Removes one access (club admin or coach of a team). The user account itself stays. */
export async function removeMembership(clubId: string, membershipId: string): Promise<Result> {
  const ids = z.object({ c: z.string().uuid(), m: z.string().uuid() }).safeParse({ c: clubId, m: membershipId });
  if (!ids.success) return { ok: false, error: "Unknown access" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .delete()
    .eq("id", membershipId)
    .eq("club_id", clubId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not remove that access" };
  return { ok: true };
}

// ---- Reads for the club page ----------------------------------------------------------

export type SeasonRow = { id: string; name: string; starts_on: string | null; ends_on: string | null; is_current: boolean };
export type TeamRow = {
  id: string;
  name: string;
  age_group: string | null;
  gender: string | null;
  season_id: string | null;
  players: { count: number }[];
};
export type MemberRow = {
  id: string;
  role: "club_admin" | "coach";
  team_id: string | null;
  profile: { full_name: string | null; email: string } | null;
};

export async function getClubDetail(clubId: string) {
  const supabase = await createClient();
  const [seasons, teams, members] = await Promise.all([
    supabase
      .from("seasons")
      .select("id, name, starts_on, ends_on, is_current")
      .eq("club_id", clubId)
      .order("is_current", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("teams")
      .select("id, name, age_group, gender, season_id, players(count)")
      .eq("club_id", clubId)
      .order("name"),
    supabase
      .from("memberships")
      .select("id, role, team_id, profile:profiles(full_name, email)")
      .eq("club_id", clubId)
      .order("role"),
  ]);
  if (seasons.error) throw seasons.error;
  if (teams.error) throw teams.error;
  if (members.error) throw members.error;
  return {
    seasons: (seasons.data ?? []) as SeasonRow[],
    teams: (teams.data ?? []) as unknown as TeamRow[],
    members: (members.data ?? []) as unknown as MemberRow[],
  };
}
