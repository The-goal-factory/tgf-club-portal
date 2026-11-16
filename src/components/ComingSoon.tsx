/** Placeholder for screens scheduled in a later phase of the plan. */
export function ComingSoon({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <>
      <div>
        <p className="eyebrow">{phase}</p>
        <h1>{title}</h1>
      </div>
      <div className="card muted">{children ?? "This screen is part of an upcoming phase."}</div>
    </>
  );
}
