"use server";

import { redirect } from "next/navigation";
import { removeClubLogo, uploadClubLogo } from "@/modules/clubs/logo";
import { requireRole } from "@/modules/auth/session";
import {
  createClub,
  createSeason,
  createTeam,
  removeMembership,
  setCurrentSeason,
  updateClub,
} from "@/modules/clubs/admin";

/** Every action here is TGF-only; the role is checked on the server before any change. */

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

function clubFields(f: FormData) {
  return {
    name: str(f, "name"),
    slug: str(f, "slug"),
    shortName: str(f, "shortName"),
    color: str(f, "color"),
    shopifyTag: str(f, "shopifyTag"),
    contactEmail: str(f, "contactEmail"),
    status: str(f, "status") || "active",
    personalizationFee: str(f, "personalizationFee") || "0",
  };
}

function back(path: string, result: { ok: boolean; error?: string }, okKey: string): never {
  if (!result.ok) redirect(`${path}?error=${encodeURIComponent(result.error ?? "Something went wrong")}`);
  redirect(`${path}?ok=${okKey}`);
}

export async function createClubAction(formData: FormData) {
  await requireRole("tgf_admin");
  const result = await createClub(clubFields(formData));
  if (!result.ok) redirect(`/admin/clubs?error=${encodeURIComponent(result.error)}`);
  redirect(`/admin/clubs/${result.data!.id}?ok=club_created`);
}

export async function updateClubAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  back(`/admin/clubs/${clubId}`, await updateClub(clubId, clubFields(formData)), "club_saved");
}

export async function uploadLogoAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  const file = formData.get("logo");
  back(`/admin/clubs/${clubId}`, await uploadClubLogo(clubId, file instanceof File ? file : null), "logo_saved");
}

export async function removeLogoAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  back(`/admin/clubs/${clubId}`, await removeClubLogo(clubId), "logo_removed");
}

export async function createSeasonAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  const result = await createSeason({
    clubId,
    name: str(formData, "name"),
    startsOn: str(formData, "startsOn"),
    endsOn: str(formData, "endsOn"),
    makeCurrent: formData.get("makeCurrent") === "on",
  });
  back(`/admin/clubs/${clubId}`, result, "season_created");
}

export async function setCurrentSeasonAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  back(`/admin/clubs/${clubId}`, await setCurrentSeason(clubId, str(formData, "seasonId")), "season_current");
}

export async function createTeamAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  const seasonId = str(formData, "seasonId");
  const gender = str(formData, "gender");
  const result = await createTeam({
    clubId,
    seasonId: seasonId === "" ? null : seasonId,
    name: str(formData, "name"),
    ageGroup: str(formData, "ageGroup"),
    gender: gender === "" ? null : gender,
  });
  back(`/admin/clubs/${clubId}`, result, "team_created");
}

export async function removeMemberAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  back(`/admin/clubs/${clubId}`, await removeMembership(clubId, str(formData, "membershipId")), "member_removed");
}
