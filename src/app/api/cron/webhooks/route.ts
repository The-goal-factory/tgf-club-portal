import { NextResponse, type NextRequest } from "next/server";
import { processPendingWebhooks } from "@/modules/shopify/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Retries webhook events that failed or were cut off. Called by Vercel Cron (vercel.json),
 *  which sends "Authorization: Bearer $CRON_SECRET". */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const processed = await processPendingWebhooks();
  return NextResponse.json({ processed });
}
