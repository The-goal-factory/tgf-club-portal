import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { SIZE_ORDER } from "@/modules/catalog/admin";
import { parseCsv } from "./csv";

/**
 * Team roster (Phase 5).
 *
 * Coaches add, edit and remove the players of their own team, one by one or by importing a CSV.
 * Writes use the signed-in user's client, so row level security ("coaches manage their roster")
 * decides which team can be touched. Removing a player only deactivates it: past orders keep
 * their lines. Saved sizes prefill new orders (Phase 6).
 */

export type Result = { ok: true; count?: number } | { ok: false; error: string };

export const MAX_IMPORT_ROWS = 150;

/** "ym", " Ym " → "YM"; "one size" → "One size"; "" → null. */
export function normalizeSize(v: unknown): string | null | undefined {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  const hit = SIZE_ORDER.find((x) => x.toLowerCase() === s.toLowerCase().replace(/\s+/g, " "));
  return hit; // undefined = not a size we know
}

const size = z.preprocess(
  (v) => {
    const n = normalizeSize(v);
    return n === undefined ? String(v) : n;
  },
  z
    .string()
    .nullable()
    .refine((v) => v === null || SIZE_ORDER.includes(v), {
      message: `Sizes must be one of: ${SIZE_ORDER.join(", ")}`,
    }),
);

export const PlayerSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  jerseyNumber: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(String(v).replace("#", "").trim())),
    z.number({ invalid_type_error: "Jersey number must be a number" }).int("Jersey number must be a whole number").min(0).max(999).nullable(),
  ),
  jerseySize: size,
  shortsSize: size,
  socksSize: size,
});
export type PlayerInput = z.infer<typeof PlayerSchema>;

const toRow = (p: PlayerInput) => ({
  first_name: p.firstName,
  last_name: p.lastName,
  jersey_number: p.jerseyNumber,
  jersey_size: p.jerseySize,
  shorts_size: p.shortsSize,
  // Socks are one size: the roster no longer asks for it and existing values are kept.
});

function firstIssue(e: z.ZodError) {
  return e.issues[0]?.message ?? "Please check the form";
}

export type Player = {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: number | null;
  jersey_size: string | null;
  shorts_size: string | null;
  socks_size: string | null;
};

export async function listPlayers(teamId: string): Promise<Player[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("players")
    .select("id, first_name, last_name, jersey_number, jersey_size, shorts_size, socks_size")
    .eq("team_id", teamId)
    .eq("active", true)
    .order("jersey_number", { nullsFirst: false })
    .order("last_name");
  return (data ?? []) as Player[];
}

async function takenNumbers(teamId: string, exceptId?: string) {
  const players = await listPlayers(teamId);
  return new Map(
    players.filter((p) => p.id !== exceptId && p.jersey_number != null).map((p) => [p.jersey_number as number, p]),
  );
}

export async function addPlayer(teamId: string, raw: unknown): Promise<Result> {
  const parsed = PlayerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const p = parsed.data;

  if (p.jerseyNumber != null) {
    const taken = (await takenNumbers(teamId)).get(p.jerseyNumber);
    if (taken) return { ok: false, error: `#${p.jerseyNumber} is already used by ${taken.first_name} ${taken.last_name}` };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("players").insert({ team_id: teamId, ...toRow(p) });
  if (error) return { ok: false, error: "Could not add the player" };
  return { ok: true };
}

export async function updatePlayer(teamId: string, playerId: string, raw: unknown): Promise<Result> {
  const parsed = PlayerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const p = parsed.data;

  if (p.jerseyNumber != null) {
    const taken = (await takenNumbers(teamId, playerId)).get(p.jerseyNumber);
    if (taken) return { ok: false, error: `#${p.jerseyNumber} is already used by ${taken.first_name} ${taken.last_name}` };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .update(toRow(p))
    .eq("id", playerId)
    .eq("team_id", teamId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not save the player" };
  return { ok: true };
}

/** Deactivates the player. Lines in past orders keep the name and number they had. */
export async function removePlayer(teamId: string, playerId: string): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("players")
    .update({ active: false })
    .eq("id", playerId)
    .eq("team_id", teamId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Could not remove the player" };
  return { ok: true };
}

/** Accepted header names (lowercase, spaces/underscores/dots removed) for each field. */
const HEADERS: Record<keyof PlayerInput | "fullName", string[]> = {
  firstName: ["firstname", "first", "nombre"],
  lastName: ["lastname", "last", "surname", "apellido"],
  fullName: ["name", "player", "playername", "fullname"],
  jerseyNumber: ["number", "#", "no", "jerseynumber", "jersey#", "numero", "número"],
  jerseySize: ["jerseysize", "jersey", "shirtsize", "shirt", "topsize"],
  shortsSize: ["shortssize", "shorts", "short"],
  socksSize: ["sockssize", "socks", "sock"],
};

const key = (h: string) => h.toLowerCase().replace(/[\s_.\-]/g, "");

/**
 * Imports players from CSV text. All or nothing: if any row has a problem nothing is saved
 * and the first problems are returned with their row numbers.
 */
export async function importPlayers(teamId: string, text: string): Promise<Result> {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length < 2) return { ok: false, error: "The file is empty. Use the template: a header row, then one player per row." };

  const header = rows[0].map(key);
  const col = (field: keyof typeof HEADERS) => header.findIndex((h) => HEADERS[field].includes(h));
  const idx = Object.fromEntries((Object.keys(HEADERS) as (keyof typeof HEADERS)[]).map((f) => [f, col(f)]));

  const hasNames = (idx.firstName >= 0 && idx.lastName >= 0) || idx.fullName >= 0;
  if (!hasNames) {
    return { ok: false, error: "Missing name columns. The first row needs First name and Last name (or Name)." };
  }

  const body = rows.slice(1);
  if (body.length > MAX_IMPORT_ROWS) return { ok: false, error: `Too many rows (max ${MAX_IMPORT_ROWS}).` };

  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const problems: string[] = [];
  const players: PlayerInput[] = [];

  body.forEach((r, n) => {
    const line = n + 2; // row number as seen in Excel
    let firstName = get(r, idx.firstName);
    let lastName = get(r, idx.lastName);
    if ((!firstName || !lastName) && idx.fullName >= 0) {
      const full = get(r, idx.fullName).replace(/\s+/g, " ");
      const cut = full.indexOf(" ");
      firstName = firstName || (cut > 0 ? full.slice(0, cut) : full);
      lastName = lastName || (cut > 0 ? full.slice(cut + 1) : "");
    }
    const parsed = PlayerSchema.safeParse({
      firstName,
      lastName,
      jerseyNumber: get(r, idx.jerseyNumber),
      jerseySize: get(r, idx.jerseySize),
      shortsSize: get(r, idx.shortsSize),
      socksSize: get(r, idx.socksSize),
    });
    if (!parsed.success) problems.push(`Row ${line}: ${firstIssue(parsed.error)}`);
    else players.push(parsed.data);
  });

  // Jersey numbers must be unique in the file and against the current roster.
  const taken = await takenNumbers(teamId);
  const seen = new Set<number>();
  players.forEach((p) => {
    if (p.jerseyNumber == null) return;
    const who = `${p.firstName} ${p.lastName}`;
    if (seen.has(p.jerseyNumber)) problems.push(`#${p.jerseyNumber} appears twice in the file (${who})`);
    else if (taken.has(p.jerseyNumber)) {
      const t = taken.get(p.jerseyNumber)!;
      problems.push(`#${p.jerseyNumber} (${who}) is already used by ${t.first_name} ${t.last_name}`);
    }
    seen.add(p.jerseyNumber);
  });

  if (problems.length) {
    const more = problems.length > 5 ? ` (+${problems.length - 5} more)` : "";
    return { ok: false, error: `Nothing was imported. ${problems.slice(0, 5).join(" · ")}${more}` };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("players").insert(players.map((p) => ({ team_id: teamId, ...toRow(p) })));
  if (error) return { ok: false, error: "Could not import the players" };
  return { ok: true, count: players.length };
}
