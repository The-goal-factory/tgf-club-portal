/** Shown instantly while the next portal screen loads, so every click responds right away. */
export default function Loading() {
  return (
    <div className="skel-page" aria-busy="true" aria-label="Loading">
      <div className="skel" style={{ width: 160, height: 14 }} />
      <div className="skel" style={{ width: "45%", height: 44 }} />
      <div className="g g4" style={{ marginTop: 8 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 110 }} />)}
      </div>
      <div className="skel" style={{ height: 220 }} />
      <div className="skel" style={{ height: 160 }} />
    </div>
  );
}
