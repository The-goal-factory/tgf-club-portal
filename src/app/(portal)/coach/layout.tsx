import { TeamSwitcher } from "@/components/TeamSwitcher";
import { getSession } from "@/modules/auth/session";
import { requireWorkspace } from "@/modules/auth/workspace";

/** Coach screens. A team switcher on top for club admins (any team of their club) and for coaches
 *  with more than one team. */
export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (session?.role !== "club_admin" && session?.role !== "coach") return <>{children}</>;
  const multiCoach = session.role === "coach" && session.memberships.filter((m) => m.role === "coach").length > 1;
  if (session.role === "coach" && !multiCoach) return <>{children}</>;

  const { teamId, teams, isClubAdmin } = await requireWorkspace();
  if (teams.length < 2 && !isClubAdmin) return <>{children}</>;
  return (
    <>
      <TeamSwitcher teams={teams.map((t) => ({ id: t.id, name: t.name }))} current={teamId} asClubAdmin={isClubAdmin} />
      {children}
    </>
  );
}
