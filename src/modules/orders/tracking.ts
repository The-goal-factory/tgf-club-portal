import type { OrderStatus } from "./status";

/**
 * Order tracking shown to clubs (agreed with TGF, Dec 2026): five steps —
 * Order Received → Order Approved → In Production → On its way → Delivered.
 *
 * TGF still moves the order through its internal production stages (PRODUCTION_STAGES below:
 * processing, sublimation, sewing, shipped from factory, with the carrier); clubs never see those
 * names. They roll up into "In Production" (processing, sublimation, sewing) and "On its way"
 * (shipped from factory, with the carrier). Dates are estimated from the usual time of each
 * internal stage; when TGF confirms a stage, later dates are re-planned from that day.
 * "Delivered" and the tracking number are always set by TGF.
 */

/** The steps a club sees, in order. */
export const CLIENT_STEPS = [
  { key: "received", label: "Order Received", detail: "Sent to The Goal Factory" },
  { key: "approved", label: "Order Approved", detail: "Approved by The Goal Factory" },
  { key: "in_production", label: "In Production", detail: "Your uniforms are being made" },
  { key: "on_its_way", label: "On its way", detail: "On its way to your club" },
  { key: "delivered", label: "Delivered", detail: "Received by your club" },
] as const;

/** Internal stages (TGF only) that show as "On its way" to the club. */
const ON_ITS_WAY_FROM = 3; // index of "factory_shipped" in PRODUCTION_STAGES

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
  submitted_at?: string | null;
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

  // Roll the internal stage up into the club's five steps (index into CLIENT_STEPS).
  const shipping = o.status === "shipped" || current >= ON_ITS_WAY_FROM;
  const clientCurrent = delivered ? 4 : shipping ? 3 : 2;
  const dates: (Date | null)[] = [
    o.submitted_at ? new Date(o.submitted_at) : null,
    new Date(o.approved_at),
    starts[0],
    starts[ON_ITS_WAY_FROM],
    estimatedDelivery,
  ];
  const steps: TimelineStep[] = CLIENT_STEPS.map((s, i) => ({
    key: s.key,
    label: s.label,
    detail: s.key === "delivered" && !delivered ? "Estimated delivery" : s.detail,
    date: dates[i],
    state: delivered || i < clientCurrent ? ("done" as const) : i === clientCurrent ? ("current" as const) : ("next" as const),
    estimated: !delivered && i > clientCurrent,
  }));
  return { steps, estimatedDelivery: delivered ? null : estimatedDelivery, confirmedByTgf: confirmedIndex >= 0 };
}

export const shortDate = (d: Date | null) =>
  d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }) : "—";
