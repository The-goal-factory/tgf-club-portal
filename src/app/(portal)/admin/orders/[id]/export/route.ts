import { notFound } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { buildFactoryExport, getReviewOrder } from "@/modules/orders/review";

/** TGF-only download of the factory spreadsheet for one team order. Never cached. */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireRole("tgf_admin");
  const { id } = await params;
  const order = await getReviewOrder(id);
  if (!order) notFound();
  if (order.status === "draft") {
    return new Response("Drafts can't be exported. Wait until the coach sends the order.", { status: 409 });
  }

  const { filename, data } = buildFactoryExport(order);
  return new Response(data as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
