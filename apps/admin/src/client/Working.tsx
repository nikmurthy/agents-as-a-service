// The steps WorkBot took with one message, each with its working (what it understood, why, the checks it ran).
// Used by Try it and by watch mode. Working lines never include contact details.
export function Working({ steps, shown = steps.length }: { steps: any[]; shown?: number }) {
  return (
    <ol className="try-steps">
      {steps.slice(0, shown).map((s: any) => (
        <li key={s.key} className={s.flag ? "flag" : ""}>
          <span className="tick" aria-hidden>{s.flag ? "!" : "✓"}</span>
          <div>
            <strong>{s.title}</strong>
            <div className="small">{s.detail}</div>
            {!!s.working?.length && (
              <details className="working">
                <summary>Show the working</summary>
                <dl>{s.working.map((w: any, i: number) => <div key={i}><dt>{w.label}</dt><dd>{w.value}</dd></div>)}</dl>
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
