import { TeamSwitcher } from "@/components/TeamSwitcher";
import { getSession } from "@/modules/auth/session";
import { requireWorkspace } from "@/modules/auth/workspace";

/** Coach screens. Club admins use them too, on any team of their club, with a team switcher on top. */
export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (session?.role !== "club_admin") return <>{children}</>;

  const { teamId, teams } = await requireWorkspace();
  return (
    <>
      <TeamSwitcher teams={teams.map((t) => ({ id: t.id, name: t.name }))} current={teamId} />
      {children}
    </>
  );
}
