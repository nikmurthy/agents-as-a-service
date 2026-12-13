import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The picture shown when heyworkbot.com is shared on social media and in messages.
export const alt = "HeyWorkBot: handles things the way you would, and checks in when it counts.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (weight: number) =>
  readFile(join(process.cwd(), `node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff`));

export default async function Image() {
  const [regular, bold] = await Promise.all([font(400), font(700)]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#F4F6F3", padding: 72, gap: 56, fontFamily: "Inter", color: "#0F2A24" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 44, fontWeight: 700, letterSpacing: "-0.03em" }}>
            <svg width="60" height="60" viewBox="0 0 1024 1024">
              <rect width="1024" height="1024" rx="224" fill="#0F2A24" />
              <path d="M342 232H682A130 130 0 0 1 812 362V562A130 130 0 0 1 682 692H470L300 812L332 692H342A130 130 0 0 1 212 562V362A130 130 0 0 1 342 232Z" fill="#8FD6B4" />
              <rect x="306" y="402" width="54" height="120" rx="27" fill="#0F2A24" />
              <rect x="396" y="337" width="54" height="250" rx="27" fill="#0F2A24" />
              <rect x="486" y="297" width="54" height="330" rx="27" fill="#0F2A24" />
              <rect x="576" y="362" width="54" height="200" rx="27" fill="#0F2A24" />
              <rect x="666" y="392" width="54" height="140" rx="27" fill="#0F2A24" />
            </svg>
            <div style={{ display: "flex" }}>HeyWork<span style={{ color: "#1F7A5C" }}>Bot</span></div>
          </div>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 700, lineHeight: 1.05, letterSpacing: "-0.03em" }}>
            Handles things the way you would, and checks in when it counts.
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#1F7A5C", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" }}>
            Join the waitlist · heyworkbot.com
          </div>
        </div>
        <div style={{ width: 360, display: "flex", flexDirection: "column", justifyContent: "center", gap: 18, background: "#0F2A24", borderRadius: 32, padding: 40, color: "#FFFFFF" }}>
          <div style={{ display: "flex", fontSize: 18, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8FD6B4" }}>You, from the van</div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, lineHeight: 1.3 }}>&quot;Hey WorkBot, anything I need to deal with this morning?&quot;</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", height: 32 }}>
            {[12, 26, 18, 32, 16, 22].map((h, i) => <div key={i} style={{ width: 6, height: h, borderRadius: 3, background: "#8FD6B4" }} />)}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Inter", data: regular, weight: 400 }, { name: "Inter", data: bold, weight: 700 }] },
  );
}

export const dynamic = "force-static";
