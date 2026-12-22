import type { OrderStatus } from "./status";
import { CLIENT_STEPS, orderTracking, shortDate, type Tracking } from "./tracking";

/**
 * Where an order is, for the club views: the five client steps of `CLIENT_STEPS`
 * (Order Received → Order Approved → In Production → On its way → Delivered).
 * Step 0 = not sent to The Goal Factory yet (draft, club approval, changes requested).
 * Before production (`kind: "pre"`) only steps 1–2 can be reached; from payment on,
 * `kind: "production"` carries the dated timeline of `orderTracking`.
 */
export const PRE_STEPS = CLIENT_STEPS.map((s) => s.label);

export type Progress =
  | { kind: "production"; step: number; total: number; name: string; detail: string; eta: string; tracking: Tracking }
  | { kind: "pre"; step: number; total: number; name: string; detail: string; eta: string; waitingOn: "coach" | "tgf" | "club" | null };

type OrderLike = {
  status: OrderStatus;
  submitted_at?: string | null;
  approved_at: string | null;
  production_stage: string | null;
  production_stage_at: string | null;
  estimated_delivery_date: string | null;
};

export function orderProgress(o: OrderLike): Progress {
  const t = orderTracking(o);
  if (t) {
    const i = t.steps.findIndex((s) => s.state === "current");
    const step = o.status === "delivered" ? t.steps.length : i >= 0 ? i + 1 : t.steps.filter((s) => s.state === "done").length;
    const cur = t.steps[Math.min(step, t.steps.length) - 1];
    return {
      kind: "production",
      step,
      total: t.steps.length,
      name: o.status === "delivered" ? "Delivered" : cur?.label ?? "In Production",
      detail: o.status === "delivered" ? "Received by your club." : `${cur?.detail ?? ""}.`,
      eta: o.status === "delivered" ? "Delivered" : shortDate(t.estimatedDelivery),
      tracking: t,
    };
  }
  const T = CLIENT_STEPS.length;
  switch (o.status) {
    case "submitted":
      return { kind: "pre", step: 1, total: T, name: "Order Received", detail: "The Goal Factory is reviewing your order.", eta: "Not dated yet", waitingOn: "tgf" };
    case "payment_pending":
      return { kind: "pre", step: 2, total: T, name: "Order Approved", detail: "Waiting for payment. Production starts as soon as it is paid.", eta: "Not dated yet", waitingOn: "club" };
    case "changes_requested":
      return { kind: "pre", step: 0, total: T, name: "Changes requested", detail: "The order went back to the coach to fix before it is sent again.", eta: "Not dated yet", waitingOn: "coach" };
    case "club_review":
      return { kind: "pre", step: 0, total: T, name: "Waiting for club approval", detail: "The club admin checks the order before it goes to The Goal Factory.", eta: "Not dated yet", waitingOn: "club" };
    case "rejected":
      return { kind: "pre", step: 1, total: T, name: "Rejected", detail: "The Goal Factory did not approve this order.", eta: "—", waitingOn: null };
    default:
      return { kind: "pre", step: 0, total: T, name: "Draft", detail: "Not sent to The Goal Factory yet.", eta: "Not dated yet", waitingOn: "coach" };
  }
}

/** Filled segments of the 5-step bar. */
export function productionSegments(p: Progress): number {
  return p.step;
}
