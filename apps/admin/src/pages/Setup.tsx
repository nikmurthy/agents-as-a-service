import { Link } from "react-router-dom";
import { get } from "../api";
import { useBiz } from "../ctx";
import { Card, useLoad } from "../ui";

// Setup as a task list (GOV.UK "Complete multiple tasks").
const STATUS: Record<string, [string, string]> = { done: ["Done", "good"], todo: ["To do", "info"], blocked: ["Can't start yet", "muted"] };

export function SetupChecklist() {
  const { id, isAdmin } = useBiz();
  const { data } = useLoad(() => get(`/businesses/${id}/setup`), [id]);
  if (!data || data.complete) return null;
  const done = data.steps.filter((s: any) => s.done).length;
  return (
    <Card title={`Get set up: ${done} of ${data.steps.length} done`}>
      <ol className="tasklist">
        {data.steps.map((s: any) => {
          const href = s.fix.startsWith("/") ? s.fix : `/b/${id}${s.fix ? "/" + s.fix : ""}`;
          // The whole row opens the screen where the step is done (or changed, once done), not just the title.
          const canOpen = !!s.fix && (!s.admin || isAdmin);
          const [word, tone] = STATUS[s.status] ?? STATUS.todo;
          const inner = (
            <>
              <div>
                <strong>{s.label}</strong>
                {s.optional && !s.done && <span className="muted small"> (optional)</span>}
                {!s.done && <div className="muted small">{s.why}{s.admin && !isAdmin ? " The HeyWorkBot admins sort this out." : ""}{s.key === "active" && s.status === "todo" ? " Use the switch below." : ""}</div>}
              </div>
              <span className={`pill ${tone}`}>{word}</span>
            </>
          );
          return <li key={s.key} className={s.status}>{canOpen ? <Link to={href} className="steplink">{inner}</Link> : inner}</li>;
        })}
      </ol>
    </Card>
  );
}
