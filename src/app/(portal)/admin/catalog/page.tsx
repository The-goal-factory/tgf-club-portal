import { ComingSoon } from "@/components/ComingSoon";
import { requireRole } from "@/modules/auth/session";

export default async function AdminCatalog() {
  await requireRole("tgf_admin");
  return (
    <ComingSoon title="Products & Prices" phase="Phase 4 · weeks 4–5">
      Sync club products from Shopify, choose what each club sees, set club prices and approved sizes.
    </ComingSoon>
  );
}
