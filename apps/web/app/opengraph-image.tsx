import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The picture shown when heyworkbot.com is shared on social media and in messages.
export const alt = "HeyWorkBot: you do the work you love, your AI team does the admin.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (weight: number) =>
  readFile(join(process.cwd(), `node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff`));

export default async function Image() {
  const [regular, bold, photo] = await Promise.all([font(400), font(700), readFile(join(process.cwd(), "public/photos/florist.jpg"))]);
  const bubble = { display: "flex", padding: "16px 24px", fontSize: 24, fontWeight: 700, borderRadius: 24 } as const;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0F2A24", fontFamily: "Inter", color: "#FFFFFF" }}>
        <div style={{ width: 680, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 60 }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 700, letterSpacing: "-0.03em" }}>
            HeyWork<span style={{ color: "#8FD6B4" }}>Bot</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 64, fontWeight: 700, lineHeight: 1.06, letterSpacing: "-0.03em" }}>
            <div style={{ display: "flex" }}>You do the work you love.</div>
            <div style={{ display: "flex", color: "#8FD6B4" }}>Your AI team does the admin.</div>
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 700 }}>Join free at heyworkbot.com</div>
        </div>
        <div style={{ width: 520, height: 630, display: "flex", position: "relative" }}>
          <img src={`data:image/jpeg;base64,${photo.toString("base64")}`} width={520} height={630} style={{ objectFit: "cover" }} />
          <div style={{ ...bubble, position: "absolute", left: 28, bottom: 108, background: "#FFFFFF", color: "#0F2A24", borderBottomLeftRadius: 4 }}>Enquiry reply drafted</div>
          <div style={{ ...bubble, position: "absolute", right: 28, bottom: 28, background: "#0F2A24", border: "2px solid #8FD6B4", borderBottomRightRadius: 4 }}>New review: reply suggested</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Inter", data: regular, weight: 400 }, { name: "Inter", data: bold, weight: 700 }] },
  );
}

export const dynamic = "force-static";
