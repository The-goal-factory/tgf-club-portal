import { ComingSoon } from "@/components/ComingSoon";
import { requireRole } from "@/modules/auth/session";

export default async function NewOrderPage() {
  await requireRole("coach", "club_admin");
  return (
    <ComingSoon title="New Team Order" phase="Phase 6 · weeks 7–9">
      The order form (one row per player, Home/Away jerseys, drafts and summary) is built in phase 6,
      reusing the approved prototype.
    </ComingSoon>
  );
}
