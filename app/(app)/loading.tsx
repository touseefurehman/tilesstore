/** Shown instantly on navigation while the server renders the next page. */
export default function Loading() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      <div className="topbar" />
      <div className="sk sk-title" />
      <div className="sk sk-sub" />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="card"><div className="sk sk-line" style={{ width: "50%" }} /><div className="sk sk-kpi" /></div>)}
      </div>
      <div className="card">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="sk sk-row" style={{ width: `${92 - i * 6}%` }} />)}
      </div>
    </div>
  );
}
