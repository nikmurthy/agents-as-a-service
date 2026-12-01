const steps: { time: string; text: string; tone?: "ink" | "green" }[] = [
  { time: "07:42", text: "Checkatrade message received" },
  { time: "07:42", text: "Triage: new enquiry → draft for OK" },
  { time: "07:42", text: "Calendar: Tue 9am free" },
  { time: "07:42", text: "Draft v1 · rate card v3 · price as range" },
  { time: "08:03", text: "Owner (voice): \"make it Wednesday\"", tone: "ink" },
  { time: "08:04", text: "Owner approved → sent", tone: "green" },
  { time: "08:19", text: "Booked Wed 9am · reminder set", tone: "green" },
];

const points = ["Who did it — an agent or you", "What it used, and how long it's kept", "Your voice instructions, written out", "Spot-checks by a real person"];

export function AuditTrail() {
  return (
    <section id="audit" className="flex scroll-mt-4 flex-wrap items-start gap-12 border-t border-rule py-12 md:py-16">
      <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
        <h2 className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">A full audit trail, in plain English</h2>
        <p className="m-0 text-[17px] leading-[1.55] text-body">
          Every job keeps a record of each step: which agent acted, what it checked, which of your rules it followed, what you changed, and when it was sent. Export it any time — for a dispute, or a customer asking what data you hold.
        </p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px] text-nav">
          {points.map((p) => <li key={p}><span aria-hidden="true">✓ </span>{p}</li>)}
        </ul>
      </div>
      {/* An example record, shown as a picture of the product. */}
      <figure className="m-0 flex min-w-0 flex-[1_1_470px] flex-col gap-3 rounded-[20px] border border-card-line bg-white p-6 shadow-[0_24px_48px_-24px_rgba(15,42,36,0.25)]">
        <figcaption className="flex items-center justify-between gap-3">
          <span className="font-semibold">Enquiry → booking · Sarah P.</span>
          <span className="font-mono text-[12px] text-muted">Job #0142</span>
        </figcaption>
        <ol className="m-0 flex list-none flex-col gap-[9px] p-0 font-mono text-[13px] text-body">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <time className="shrink-0 text-muted">{s.time}</time>
              <span className={s.tone === "ink" ? "text-ink" : s.tone === "green" ? "text-green" : undefined}>{s.text}</span>
            </li>
          ))}
        </ol>
        {/* Looks like the product's button; on this page it's only an illustration, so it isn't clickable. */}
        <span aria-hidden="true" className="flex h-10 items-center self-start rounded-[10px] border border-button-line bg-white px-3.5 text-[14px] font-semibold text-ink">
          Export trail
        </span>
      </figure>
    </section>
  );
}
