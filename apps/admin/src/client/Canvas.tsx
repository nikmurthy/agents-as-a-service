import { useEffect, useMemo, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, Handle, Position, MarkerType, useNodesState, useReactFlow,
  type Node, type Edge, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { get, put } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, Loading, useAction, useLoad } from "../ui";

// The canvas: how WorkBot handles a message, as boxes you can move around. Drag optional steps on from the left
// to switch them on, or remove them to switch them off. The safety steps (read and sort, check, your approval)
// are locked: the order is fixed in code so they always run. Settings for each step stay on How WorkBot works.
// Box positions are remembered in this browser only.

type Step = {
  id: string; title: string; line: string; locked?: boolean; useCase?: string; settings?: string; lane: 0 | 1;
  at: [number, number]; // default position: three rows, so it fits on a laptop screen
  back?: boolean;       // on the second row the flow runs right to left
};

const STEPS: Step[] = [
  { id: "arrive", at: [0, 0], title: "Message arrives", line: "Email, WhatsApp, your website, social or Checkatrade", locked: true, settings: "connections", lane: 0 },
  { id: "triage", at: [250, 0], title: "Read and sort", line: "What is it, how urgent? Emergencies, complaints and health questions go straight to you.", locked: true, lane: 0 },
  { id: "booking", at: [500, 0], title: "Offer times", line: "Real free times from your calendar, pencilled in while they choose.", useCase: "book_appointments", settings: "flows?flow=enquiry&step=booking", lane: 0 },
  { id: "drafting", at: [750, 0], title: "Write the reply", line: "In your words, from your prices and services.", locked: true, settings: "flows?flow=enquiry&step=reply", lane: 0 },
  { id: "reviewer", back: true, at: [750, 190], title: "Check the reply", line: "A second AI scores it; low scores are flagged for you.", locked: true, lane: 0 },
  { id: "approve", back: true, at: [500, 190], title: "You approve", line: "Nothing goes without your OK, except kinds you've said can go automatically.", locked: true, settings: "flows?flow=enquiry&step=approve", lane: 0 },
  { id: "send", back: true, at: [250, 190], title: "Sent", line: "By the channel it came in on.", locked: true, lane: 0 },
  { id: "chase", at: [0, 380], title: "Chase quiet quotes", line: "One friendly nudge when a quote goes quiet.", useCase: "chase_quotes", settings: "flows?flow=quotes&step=wait", lane: 1 },
  { id: "feedback", at: [250, 380], title: "Ask for feedback", line: "A thank-you and your review link once the job's done.", useCase: "ask_feedback", settings: "flows?flow=enquiry&step=feedback", lane: 1 },
];
const OPTIONAL = STEPS.filter((s) => s.useCase);

type StepData = { step: Step; canManage: boolean; onRemove: (s: Step) => void; onOpen: (s: Step) => void; auto?: number };

function StepNode({ data }: NodeProps<Node<StepData>>) {
  const s = data.step;
  return (
    <div className={`cv-node ${s.locked ? "locked" : "optional"}`} onDoubleClick={() => data.onOpen(s)}>
      <Handle type="target" position={s.back ? Position.Right : s.lane ? Position.Top : Position.Left} isConnectable={false} />
      <div className="cv-head">
        <strong>{s.title}</strong>
        {s.locked
          ? <span className="cv-lock" title="Always on: keeps your customers safe">🔒</span>
          : data.canManage && <button className="cv-x nodrag" aria-label={`Switch off ${s.title}`} onClick={() => data.onRemove(s)}>×</button>}
      </div>
      <p>{s.line}</p>
      {s.id === "approve" && !!data.auto && <span className="cv-tag">{data.auto} kind{data.auto === 1 ? "" : "s"} sent automatically</span>}
      <button className="link nodrag" onClick={() => data.onOpen(s)}>Details</button>
      <Handle type="source" position={s.id === "send" ? Position.Bottom : s.back ? Position.Left : Position.Right} isConnectable={false} />
    </div>
  );
}
const nodeTypes = { step: StepNode };

const layoutKey = (id: string) => `hwb.canvas.v1.${id}`;
const loadLayout = (id: string): Record<string, { x: number; y: number }> => {
  try { return JSON.parse(localStorage.getItem(layoutKey(id)) ?? "{}"); } catch { return {}; }
};
const saveLayout = (id: string, nodes: Node[]) => {
  try { localStorage.setItem(layoutKey(id), JSON.stringify(Object.fromEntries(nodes.map((n) => [n.id, n.position])))); } catch { /* storage blocked */ }
};

export function Canvas() {
  return <ReactFlowProvider><Board /></ReactFlowProvider>;
}

function Board() {
  const { id, canManage } = useBiz();
  const flows = useLoad(() => get(`/businesses/${id}/flows`), [id]);
  const act = useAction();
  const [open, setOpen] = useState<Step | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<StepData>>([]);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const on = (s: Step) => !s.useCase || !!flows.data?.useCases?.[s.useCase]?.enabled;
  const autoKinds = flows.data ? flows.data.kinds.filter((k: any) => k.state === "on").length : 0;
  const toggle = (s: Step, enabled: boolean) => act.run(async () => { await put(`/businesses/${id}/flows/${s.useCase}`, { enabled }); flows.reload(); });

  const shown = useMemo(() => STEPS.filter(on), [flows.data]);
  useEffect(() => {
    if (!flows.data) return;
    const saved = loadLayout(id);
    setNodes((prev) => shown.map((s) => {
      const def = { x: s.at[0], y: s.at[1] };
      const p = prev.find((n) => n.id === s.id)?.position ?? saved[s.id] ?? def;
      return { id: s.id, type: "step", position: p, draggable: true,
        data: { step: s, canManage, onRemove: (x: Step) => toggle(x, false), onOpen: setOpen, auto: autoKinds } };
    }));
  }, [shown, autoKinds, canManage]);

  useEffect(() => { if (nodes.length) saveLayout(id, nodes); }, [nodes]);
  useEffect(() => { const t = setTimeout(() => fitView({ padding: 0.2 }), 350); return () => clearTimeout(t); }, [nodes.length]);

  // Edges follow the fixed order of the steps that are switched on.
  const edges: Edge[] = useMemo(() => {
    const main = shown.filter((s) => s.lane === 0), after = shown.filter((s) => s.lane === 1);
    const chain = [...main, ...after];
    return chain.slice(1).map((s, i) => ({
      id: `${chain[i].id}-${s.id}`, source: chain[i].id, target: s.id, type: "smoothstep", animated: s.lane === 1 && chain[i].lane === 0,
      label: s.lane === 1 && chain[i].lane === 0 ? "days later" : undefined,
      markerEnd: { type: MarkerType.ArrowClosed, color: "#1F7A5C" }, style: { stroke: "#1F7A5C", strokeWidth: 2 },
    }));
  }, [shown]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const sid = e.dataTransfer.getData("application/x-hwb-step");
    const s = OPTIONAL.find((x) => x.id === sid);
    if (!s || !canManage) return;
    const pos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    try { const l = loadLayout(id); l[s.id] = pos; localStorage.setItem(layoutKey(id), JSON.stringify(l)); } catch { /* storage blocked */ }
    toggle(s, true);
  };

  if (flows.error) return <ErrorNote message={flows.error} />;
  if (!flows.data) return <Loading />;
  const palette = OPTIONAL.filter((s) => !on(s));
  return (
    <section className="canvas-page">
      <header className="chead row-head">
        <div><span className="mono">How WorkBot works</span><h1>Canvas</h1></div>
        <Link to={`/b/${id}/flows`} className="button">List view and settings</Link>
      </header>
      <p className="muted small">Drag steps around to lay them out your way. Drag an extra step on from the left to switch it on; press × to switch it off. Locked steps always run, in this order, to keep customers safe.</p>
      <ErrorNote message={act.error} />
      <div className="canvas-grid">
        <aside className="cv-palette" aria-label="Steps you can add">
          <strong>Add a step</strong>
          {!canManage && <p className="muted small">Only owners can change steps.</p>}
          {palette.length ? palette.map((s) => (
            <div key={s.id} className="cv-chip" draggable={canManage} onDragStart={(e) => { e.dataTransfer.setData("application/x-hwb-step", s.id); e.dataTransfer.effectAllowed = "move"; }}>
              <strong>{s.title}</strong><span>{s.line}</span>
              {canManage && <button className="link" onClick={() => toggle(s, true)}>Add</button>}
            </div>
          )) : <p className="muted small">Every extra step is on.</p>}
        </aside>
        <div className="cv-board" onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }} onDrop={onDrop}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange}
            nodesConnectable={false} elementsSelectable fitView fitViewOptions={{ padding: 0.15 }}
            proOptions={{ hideAttribution: true }} minZoom={0.3}>
            <Background gap={20} color="#DDE3DF" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </div>
      {open && (
        <div className="cv-panel" role="dialog" aria-label={open.title}>
          <div className="row-top"><h2>{open.title}</h2><button className="link" onClick={() => setOpen(null)}>Close</button></div>
          <p>{open.line}</p>
          {open.locked && <p className="note small">Always on. The order is fixed in code so these checks run on every message.</p>}
          {open.useCase && <p className="small">Status: <strong>{on(open) ? "On" : "Off"}</strong></p>}
          {open.settings && <Link className="button primary" to={`/b/${id}/${open.settings}`}>Change its settings</Link>}
        </div>
      )}
    </section>
  );
}
