import { ComingSoon } from "@/components/ComingSoon";
import { requireRole } from "@/modules/auth/session";

export default async function ClubCoaches() {
  await requireRole("club_admin");
  return (
    <ComingSoon title="Coaches" phase="Phase 2 · week 2">
      Inviting coaches by email and seeing who activated their account.
    </ComingSoon>
  );
}
