import { useState, type ReactElement } from "react";

/**
 * A friendly face for each person on "Your team". Drawn in code (original characters, no stock or look-alike art),
 * so it loads instantly and matches the brand. To use real portraits instead, drop one image per member into
 * apps/admin/public/team/ named after the member's key, e.g. office.webp: it is used when present, and the
 * drawn face is the fallback.
 */
export type Look = { bg: string; skin: string; hair: string; shirt: string; style: "short" | "long" | "bun" | "curly" | "cap" | "bob"; glasses?: boolean };

// Shapes are drawn on a 64x64 canvas: shoulders, neck, head (centre 32,27, radius 11), then hair.
const HAIR: Record<Look["style"], (c: string) => ReactElement> = {
  short: (c) => <path d="M20.5 26c-.5-9 5-13.5 11.5-13.5S44 17 43.5 26c-2.5-4.5-6.500-6.500-11.500-6.500S23 21.500 20.500 26z" fill={c} />,
  long: (c) => <path d="M20 29c-1.500-11 4-17 12-17s13.500 6 12 17l.5 14c-2 2.500-5.500 2-6.500-.500L38 27c-3-2.500-7-3.500-11-3-2 .500-3.500 1.500-4.500 3.500L21 42.500c-1 2.500-4.500 3-6.500.500z" fill={c} />,
  bun: (c) => (<><circle cx="32" cy="12.500" r="5.200" fill={c} /><path d="M20.500 27c-.500-9 5-13.500 11.500-13.500S44 18 43.500 27c-2.500-5-6.500-7-11.500-7S23 22 20.500 27z" fill={c} /></>),
  curly: (c) => (<g fill={c}>{[[22, 22], [27, 16.500], [34, 15.500], [41, 19], [43.500, 26], [20.500, 28.500], [31, 19]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5.600" />)}</g>),
  cap: (c) => (<><path d="M20.500 24c0-8 5-12 11.500-12S43.500 16 43.500 24z" fill={c} /><path d="M40 23.500h9c0 2-3 3.500-9 3z" fill={c} /></>),
  bob: (c) => <path d="M19.500 33c-1-12 4.500-20 12.500-20s13.500 8 12.500 20c-.500 1.500-3 1.500-3.500 0-.500-4-.500-8-2-9.500-3.500-2-8-2.500-13-1-1.500 1.500-2 6-2.500 10.500-.500 1.500-3 1.500-4 0z" fill={c} />,
};

export function TeamAvatar({ id, look, size = 56, label }: { id: string; look: Look; size?: number; label: string }) {
  const [photo, setPhoto] = useState(false);
  return (
    <span className="tavatar" style={{ width: size, height: size }}>
      {!photo && (
        <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={label}>
          <circle cx="32" cy="32" r="32" fill={look.bg} />
          <path d="M8 64c1-11 10-17 24-17s23 6 24 17z" fill={look.shirt} />
          <path d="M26.500 40h11v9c-3 3-8 3-11 0z" fill={look.skin} />
          <circle cx="32" cy="27" r="11" fill={look.skin} />
          {HAIR[look.style](look.hair)}
          <circle cx="27.800" cy="27.500" r="1.300" fill="#0F2A24" />
          <circle cx="36.200" cy="27.500" r="1.300" fill="#0F2A24" />
          <path d="M28.300 32c2.200 2 5.200 2 7.400 0" fill="none" stroke="#0F2A24" strokeWidth="1.300" strokeLinecap="round" />
          {look.glasses && (<g fill="none" stroke="#0F2A24" strokeWidth="1"><circle cx="27.800" cy="27.500" r="3.400" /><circle cx="36.200" cy="27.500" r="3.400" /><path d="M31.200 27.500h1.600" /></g>)}
        </svg>
      )}
      {/* A portrait, if one has been added: loaded quietly and shown only once it's there. */}
      <img src={`/team/${id}.webp`} alt={photo ? label : ""} width={size} height={size} hidden={!photo} onLoad={(e) => setPhoto(e.currentTarget.naturalWidth > 0)} onError={() => setPhoto(false)} />
    </span>
  );
}
