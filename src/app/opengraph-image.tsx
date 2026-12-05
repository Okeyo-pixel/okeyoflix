import { ImageResponse } from "next/og";
import { SITE_DESCRIPTION, SITE_NAME } from "@/config/site";

export const alt = SITE_NAME;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Shared Open Graph image: wordmark on the dark brand background (BUILD_PLAN Phase 9). */
export default function OgImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "linear-gradient(135deg, #191a23 0%, #22232e 60%, #2a3a12 100%)",
        color: "#fff",
      }}
    >
      <div style={{ fontSize: 110, fontWeight: 800, letterSpacing: 8, color: "#b9ff66" }}>
        {SITE_NAME.toUpperCase()}
      </div>
      <div style={{ marginTop: 24, fontSize: 36, maxWidth: 900, color: "#d9d9d9" }}>
        {SITE_DESCRIPTION}
      </div>
    </div>,
    size,
  );
}
