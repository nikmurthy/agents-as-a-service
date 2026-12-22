// A photo with two message bubbles on it, the look of our social posts. The people are stock models (Pexels, free
// licence), never presented as customers: florist 5414318, barber 14781974, kitchen 10159292.
export function Photo({ src, alt, width, height, bubbles, ticks = false, eager = false, className = "" }: {
  src: string; alt: string; width: number; height: number; bubbles: [string, string]; ticks?: boolean; eager?: boolean; className?: string;
}) {
  const bubble = "flex w-fit max-w-[88%] items-center gap-2.5 px-4 py-3 text-[15px] font-medium leading-snug shadow-[0_6px_20px_rgba(15,42,36,0.3)]";
  return (
    <figure className={`relative m-0 overflow-hidden bg-ink ${className}`}>
      <img src={src} alt={alt} width={width} height={height} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined}
        className="absolute inset-0 h-full w-full object-cover object-top" />
      <figcaption className="absolute inset-x-4 bottom-4 flex flex-col gap-2.5 sm:inset-x-6 sm:bottom-6">
        <span className={`${bubble} rounded-[18px] rounded-bl-[4px] bg-white text-ink`}>{ticks && <Tick />}{bubbles[0]}</span>
        <span className={`${bubble} self-end rounded-[18px] rounded-br-[4px] border border-mint bg-ink text-white`}>{ticks && <Tick />}{bubbles[1]}</span>
      </figcaption>
    </figure>
  );
}

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M4 12.5l5.5 5.5L20 6.5" />
    </svg>
  );
}
