import { orderProgress, productionSegments, PRE_STEPS, type Progress } from "@/modules/orders/progress";
import { STATUS_LABEL, type OrderStatus } from "@/modules/orders/status";
import { shortDate } from "@/modules/orders/tracking";

type OrderLike = Parameters<typeof orderProgress>[0];

/** Seven thin segments, one per production stage. */
export function SegBar({ filled, total = 7, dark = false }: { filled: number; total?: number; dark?: boolean }) {
  return (
    <div className={`segs${dark ? " segs--dark" : ""}`} aria-hidden>
      {Array.from({ length: total }, (_, i) => <span key={i} className={i < filled ? "f" : ""} />)}
    </div>
  );
}

/** "Progress" cell for order tables: status text + 7-segment bar. */
export function ProgressCell({ order }: { order: OrderLike }) {
  const p = orderProgress(order);
  const label = p.kind === "production" ? `${p.name} · ${p.step} of ${p.total}` : STATUS_LABEL[order.status as OrderStatus];
  return (
    <div style={{ minWidth: 170 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: order.status === "changes_requested" ? "var(--err)" : "var(--ink)" }}>{label}</div>
      <div style={{ marginTop: 6 }}><SegBar filled={productionSegments(p)} /></div>
    </div>
  );
}

/** The black tracking block at the top of an order (production rail, or the 5 steps before it). */
export function TrackBlock({ progress, orderedOn, note }: { progress: Progress; orderedOn: string | null; note?: string | null }) {
  const p = progress;
  const steps =
    p.kind === "production"
      ? p.tracking.steps.map((s, i) => ({
          name: s.label,
          date: s.date ? `${s.estimated ? "est. " : ""}${shortDate(s.date)}` : "",
          state: i + 1 < p.step ? "done" : i + 1 === p.step ? (s.key === "delivered" && s.state === "done" ? "done" : "now") : "todo",
        }))
      : PRE_STEPS.map((name, i) => ({ name, date: "", state: i + 1 < p.step ? "done" : i + 1 === p.step ? "now" : "todo" }));
  return (
    <section className="card card--dark trackblock" aria-label="Order tracking">
      <div className="tb-head">
        <div style={{ flex: "1 1 380px" }}>
          <p className="eb" style={{ color: "var(--side-muted)" }}>
            {p.kind === "production" ? `Track your order · Stage ${p.step} of ${p.total}` : `Before production · Step ${p.step} of ${p.total}`}
          </p>
          <div className="h tb-title">{p.name}</div>
          <div className="tb-detail">{p.detail}</div>
        </div>
        <div className="tb-eta">
          <p className="eb" style={{ color: "var(--side-muted)" }}>Estimated delivery</p>
          <div className="h" style={{ fontSize: 56, marginTop: 8 }}>{p.eta}</div>
          {orderedOn && <div style={{ marginTop: 6, fontSize: 14, color: "var(--side-muted)" }}>Ordered {orderedOn}</div>}
        </div>
      </div>
      {note && (
        <div className="tb-note">
          <strong>Note from The Goal Factory</strong>
          <div>{note}</div>
        </div>
      )}
      <div style={{ overflowX: "auto", marginTop: 36 }}>
        <ol className="rail" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`, minWidth: steps.length * 112 }}>
          {steps.map((s, i) => (
            <li key={s.name} className={`rail-${s.state}`}>
              <div className="rail-line"><span className="rail-dot" />{i < steps.length - 1 && <span className="rail-bar" />}</div>
              <div className="mono" style={{ marginTop: 14, color: "var(--side-muted)" }}>{String(i + 1).padStart(2, "0")}</div>
              <div className="rail-name">{s.name}</div>
              {s.date && <div style={{ fontSize: 13, color: "var(--side-muted)", marginTop: 2 }}>{s.date}</div>}
            </li>
          ))}
        </ol>
      </div>
      {p.kind === "production" && (
        <div className="tb-foot">
          {p.tracking.confirmedByTgf ? "The current stage is confirmed by The Goal Factory. Later dates are estimates." : "Dates are estimated from usual production times. The Goal Factory confirms each stage."}
        </div>
      )}
    </section>
  );
}

/** "Stage by stage" list under the tracking block (production only). */
export function StageList({ progress }: { progress: Progress }) {
  if (progress.kind !== "production") return null;
  const p = progress;
  return (
    <ol className="stagelist">
      {p.tracking.steps.map((s, i) => {
        const state = i + 1 < p.step || (s.key === "delivered" && s.state === "done") ? "done" : i + 1 === p.step ? "now" : "todo";
        return (
          <li key={s.key} className={`sl-${state}`}>
            <span className="mono muted" style={{ width: 24, paddingTop: 4 }}>{String(i + 1).padStart(2, "0")}</span>
            <span className="sl-dot" aria-hidden />
            <div className="grow">
              <div className="h" style={{ fontSize: 20 }}>{s.label}</div>
              <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>{s.detail}.</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{s.date ? `${s.estimated ? "est. " : ""}${shortDate(s.date)}` : "—"}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{state === "done" ? "Confirmed" : state === "now" ? "In progress" : "Estimate"}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
