"use server";

import { redirect } from "next/navigation";
import { requireWorkspace } from "@/modules/auth/workspace";
import { addPlayer, importPlayers, removePlayer, updatePlayer, type Result } from "@/modules/roster/roster";

/** The team comes from the session (coach) or the chosen team (club admin), never from the form. */

const MAX_FILE_BYTES = 512 * 1024;
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

const playerFields = (f: FormData) => ({
  firstName: str(f, "firstName"),
  lastName: str(f, "lastName"),
  jerseyNumber: str(f, "jerseyNumber"),
  jerseySize: str(f, "jerseySize"),
  shortsSize: str(f, "shortsSize"),
  socksSize: str(f, "socksSize"),
});

async function coachTeam() {
  const { teamId } = await requireWorkspace();
  if (!teamId) redirect("/coach");
  return teamId;
}

function back(result: Result, okKey: string): never {
  if (!result.ok) redirect(`/coach/roster?error=${encodeURIComponent(result.error)}`);
  const count = result.count != null ? `&count=${result.count}` : "";
  redirect(`/coach/roster?ok=${okKey}${count}`);
}

export async function addPlayerAction(formData: FormData) {
  const teamId = await coachTeam();
  back(await addPlayer(teamId, playerFields(formData)), "player_added");
}

export async function updatePlayerAction(formData: FormData) {
  const teamId = await coachTeam();
  back(await updatePlayer(teamId, str(formData, "playerId"), playerFields(formData)), "player_saved");
}

export async function removePlayerAction(formData: FormData) {
  const teamId = await coachTeam();
  back(await removePlayer(teamId, str(formData, "playerId")), "player_removed");
}

export async function importPlayersAction(formData: FormData) {
  const teamId = await coachTeam();
  const file = formData.get("file");
  let text = str(formData, "pasted");

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) back({ ok: false, error: "The file is too big (max 512 KB)." }, "");
    if (!/\.(csv|txt)$/i.test(file.name)) {
      back({ ok: false, error: "Upload a .csv file. In Excel: File → Save As → CSV (Comma delimited)." }, "");
    }
    text = await file.text();
  }
  if (!text.trim()) back({ ok: false, error: "Choose a CSV file or paste the rows first." }, "");

  back(await importPlayers(teamId, text), "players_imported");
}
