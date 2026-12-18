import type { OrderStatus } from "./status";

/**
 * Production tracking shown to clubs (Dec 2026).
 *
 * After TGF approves an order, the portal shows its production stages with estimated dates,
 * based on the usual time each stage takes. TGF can confirm the real stage at any moment; the
 * stages after it are then estimated from that date, so a delay at the factory is visible.
 * "Delivered" and the tracking number are always set by TGF.
 */

export const PRODUCTION_STAGES = [
  { key: "processing", label: "Processing", detail: "Order checked and sent to the factory", days: 3 },
  { key: "sublimation", label: "Sublimation", detail: "Designs printed on the fabric", days: 7 },
  { key: "sewing", label: "Sewing", detail: "Uniforms cut and sewn", days: 7 },
  { key: "factory_shipped", label: "Shipped from factory", detail: "On the way to The Goal Factory", days: 7 },
  { key: "in_transit", label: "On its way to you", detail: "With the carrier", days: 5 },
] as const;

export type ProductionStage = (typeof PRODUCTION_STAGES)[number]["key"];

/** Days from approval to delivery with the usual times (29). */
export const USUAL_DAYS = PRODUCTION_STAGES.reduce((n, s) => n + s.days, 0);

export type TimelineStep = {
  key: string;
  label: string;
  detail: string;
  date: Date | null; // when it starts (estimated unless done/confirmed)
  state: "done" | "current" | "next";
  estimated: boolean;
};

export type Tracking = {
  steps: TimelineStep[];
  estimatedDelivery: Date | null;
  confirmedByTgf: boolean; // the current stage was set by TGF
};

const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);

export function orderTracking(o: {
  status: OrderStatus;
  approved_at: string | null;
  production_stage: string | null;
  production_stage_at: string | null;
  estimated_delivery_date: string | null;
}, now = new Date()): Tracking | null {
  const started = ["confirmed", "in_production", "quality_control", "shipped", "delivered"].includes(o.status);
  if (!started || !o.approved_at) return null;

  // Start date of each stage with the usual durations from approval.
  const starts: Date[] = [];
  let cursor = new Date(o.approved_at);
  for (const s of PRODUCTION_STAGES) {
    starts.push(cursor);
    cursor = addDays(cursor, s.days);
  }

  // Current stage: the one TGF confirmed, or else the one the calendar says.
  const confirmedIndex = PRODUCTION_STAGES.findIndex((s) => s.key === o.production_stage);
  let current: number;
  if (confirmedIndex >= 0) {
    current = confirmedIndex;
    // Re-plan from the date TGF confirmed it.
    let c = new Date(o.production_stage_at ?? o.approved_at);
    for (let i = confirmedIndex; i < PRODUCTION_STAGES.length; i++) {
      if (i > confirmedIndex || c > starts[i]) starts[i] = c;
      c = addDays(starts[i], PRODUCTION_STAGES[i].days);
    }
  } else {
    current = 0;
    for (let i = 0; i < starts.length; i++) if (now >= starts[i]) current = i;
  }
  // TGF's shipping statuses win over the calendar.
  if (o.status === "shipped") current = Math.max(current, PRODUCTION_STAGES.length - 1);

  const delivered = o.status === "delivered";
  const lastEnd = addDays(starts[starts.length - 1], PRODUCTION_STAGES[PRODUCTION_STAGES.length - 1].days);
  const estimatedDelivery = o.estimated_delivery_date ? new Date(`${o.estimated_delivery_date}T12:00:00Z`) : lastEnd;

  const steps: TimelineStep[] = [
    { key: "approved", label: "Order approved", detail: "Confirmed by The Goal Factory", date: new Date(o.approved_at), state: "done", estimated: false },
    ...PRODUCTION_STAGES.map((s, i) => ({
      key: s.key,
      label: s.label,
      detail: s.detail,
      date: starts[i],
      state: delivered || i < current ? ("done" as const) : i === current ? ("current" as const) : ("next" as const),
      estimated: !delivered && i > current,
    })),
    {
      key: "delivered",
      label: "Delivered",
      detail: delivered ? "Received" : "Estimated delivery",
      date: estimatedDelivery,
      state: delivered ? "done" : "next",
      estimated: !delivered,
    },
  ];
  return { steps, estimatedDelivery: delivered ? null : estimatedDelivery, confirmedByTgf: confirmedIndex >= 0 };
}

export const shortDate = (d: Date | null) =>
  d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }) : "—";
