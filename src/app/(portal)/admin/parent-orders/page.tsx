import { ComingSoon } from "@/components/ComingSoon";
import { requireRole } from "@/modules/auth/session";

export default async function ParentOrders() {
  await requireRole("tgf_admin");
  return (
    <ComingSoon title="Parent Orders" phase="Phase 8 · weeks 12–13">
      Individual orders from the club stores in Shopify, linked to each club by product tag.
    </ComingSoon>
  );
}
