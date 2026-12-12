import { ImageResponse } from "next/og";
import { LogoMark } from "@/components/LogoMark";
import { PLAYOFF_MODELS } from "@/lib/playoff-models/registry";
import { SITE_NAME } from "@/lib/site";
import { DEFAULT_HOME_MODEL } from "@/lib/home/summary";

export const alt = `${SITE_NAME}: what would the College Football Playoff look like without a committee?`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share preview for every page (pages without their own image inherit the root one). Matches the homepage's
 * playoff what-if pitch (Nick, 2026-12-11); the model chips come from the registry. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 88px",
          background: "#fbfaf8",
          color: "#16181d",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <LogoMark size={64} />
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>{SITE_NAME}</div>
        </div>
        <div style={{ marginTop: 44, fontSize: 76, fontWeight: 700, letterSpacing: -2, lineHeight: 1.08, maxWidth: 1000 }}>
          What would the playoff look like without a committee?
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 48 }}>
          {PLAYOFF_MODELS.map((m) => {
            const on = m.slug === DEFAULT_HOME_MODEL;
            return (
              <div
                key={m.slug}
                style={{
                  display: "flex",
                  padding: "8px 18px",
                  borderRadius: 999,
                  fontSize: 21,
                  fontWeight: 600,
                  border: `2px solid ${on ? "#16181d" : "#e4e2dd"}`,
                  background: on ? "#16181d" : "#ffffff",
                  color: on ? "#fbfaf8" : "#5d6470",
                }}
              >
                {m.label}
              </div>
            );
          })}
        </div>
      </div>
    ),
    size,
  );
}
