import type { TeamSpend } from "@/modules/analytics/spend";

export const money = (n: number) =>
  `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Horizontal bars: counted purchases per team this season (pipeline shown as a lighter tail). */
export function SpendBars({ teams }: { teams: TeamSpend[] }) {
  const max = Math.max(1, ...teams.map((t) => t.total + t.pipeline));
  if (!teams.length) return <p className="muted">No teams this season yet.</p>;
  return (
    <div className="bars">
      {teams.map((t) => (
        <div className="bar-row" key={t.teamId}>
          <span className="bar-label">{t.name}</span>
          <div className="bar-track" aria-hidden>
            <div className="bar-fill" style={{ width: `${(t.total / max) * 100}%` }} />
            <div className="bar-pipe" style={{ width: `${(t.pipeline / max) * 100}%` }} />
          </div>
          <span className="bar-value">
            {money(t.total)}
            {t.pipeline > 0 && <small className="muted"> + {money(t.pipeline)} in progress</small>}
          </span>
        </div>
      ))}
    </div>
  );
}
