import { shortDate, type Tracking } from "@/modules/orders/tracking";

/** Production stages with their dates. Estimated dates are marked "est.". */
export function OrderTimeline({ tracking, trackingNumber }: { tracking: Tracking; trackingNumber?: string | null }) {
  return (
    <section className="card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <h2 style={{ margin: 0 }}>Production tracking</h2>
        {tracking.estimatedDelivery && (
          <span>
            Estimated delivery: <b>{shortDate(tracking.estimatedDelivery)}</b>
          </span>
        )}
      </div>
      <ol className="timeline">
        {tracking.steps.map((s) => (
          <li key={s.key} className={`tl-${s.state}`}>
            <span className="tl-dot" aria-hidden />
            <div>
              <b>{s.label}</b>
              {s.state === "current" && <span className="tl-now">Now</span>}
              <div className="muted" style={{ fontSize: 13 }}>
                {s.detail} · {s.estimated ? "est. " : ""}
                {shortDate(s.date)}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {trackingNumber && (
        <p style={{ marginBottom: 0 }}>
          Tracking number: <b>{trackingNumber}</b>
        </p>
      )}
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
        {tracking.confirmedByTgf
          ? "The current stage was confirmed by The Goal Factory. Later dates are estimates."
          : "Dates are estimated from usual production times. The Goal Factory updates them if anything changes."}
      </p>
    </section>
  );
}
