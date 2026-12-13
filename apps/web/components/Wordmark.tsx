/** Speech-bubble-and-voice mark, then "HeyWork" in ink and "Bot" in green. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true" focusable="false" className="shrink-0">
      <rect width="1024" height="1024" rx="224" fill="#0F2A24" />
      <path
        d="M342 232H682A130 130 0 0 1 812 362V562A130 130 0 0 1 682 692H470L300 812L332 692H342A130 130 0 0 1 212 562V362A130 130 0 0 1 342 232Z"
        fill="#8FD6B4"
      />
      <g fill="#0F2A24">
        <rect x="306" y="402" width="54" height="120" rx="27" />
        <rect x="396" y="337" width="54" height="250" rx="27" />
        <rect x="486" y="297" width="54" height="330" rx="27" />
        <rect x="576" y="362" width="54" height="200" rx="27" />
        <rect x="666" y="392" width="54" height="140" rx="27" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <a href="/" aria-label="HeyWorkBot home" className="inline-flex items-center gap-[10px] text-[24px] font-bold tracking-[-0.03em] text-ink no-underline hover:text-ink">
      <LogoMark />
      <span>
        HeyWork<span className="text-green">Bot</span>
      </span>
    </a>
  );
}
