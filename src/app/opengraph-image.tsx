import { ImageResponse } from "next/og";

export const alt = "Chessley — Local-First Chess Game Analyzer powered by Stockfish 19";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

function KnightSvg({ color, size = 34 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 45 45" fill="none">
      <path
        d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"
        fill={color}
        stroke={color === "#ffffff" ? "#0f172a" : "#ffffff"}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10"
        fill={color}
        stroke={color === "#ffffff" ? "#0f172a" : "#ffffff"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KingSvg({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 45 45" fill="none">
      <path d="M22.5 11.63V6M20 8h5" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
        fill="#1e293b"
        stroke="#0f172a"
        strokeWidth="1.5"
      />
      <path
        d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
        fill="#1e293b"
        stroke="#0f172a"
        strokeWidth="1.5"
      />
    </svg>
  );
}

export default function OpenGraphImage() {
  const boardSquares = Array.from({ length: 16 }, (_, idx) => {
    const r = Math.floor(idx / 4);
    const c = idx % 4;
    return {
      isLight: (r + c) % 2 === 0,
      hasKnight: r === 1 && c === 1,
      hasKing: r === 0 && c === 2,
      isBrilliant: r === 1 && c === 1,
    };
  });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "56px 64px",
          background:
            "linear-gradient(135deg, #f3f5fa 0%, #e8f1ff 38%, #e6faf6 72%, #fffbeb 100%)",
          fontFamily: "sans-serif",
          color: "#0f172a",
        }}
      >
        {/* Left: Brand + Headline + Feature Pills */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "660px",
            height: "460px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "16px",
                background: "#0f172a",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "30px",
                fontWeight: 800,
                boxShadow: "0 14px 28px -8px rgba(15, 23, 42, 0.35)",
              }}
            >
              <KnightSvg color="#ffffff" size={34} />
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "30px", fontWeight: 800, letterSpacing: "-0.02em" }}>
                Chessley
              </span>
              <span style={{ fontSize: "16px", fontWeight: 600, color: "#475569" }}>
                Free · Open Source · Local-First
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div
              style={{
                fontSize: "52px",
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                color: "#0f172a",
              }}
            >
              Stockfish 19 Game Review &amp; Blunder Lab.
            </div>
            <div style={{ fontSize: "22px", lineHeight: 1.4, color: "#334155", fontWeight: 500 }}>
              All 11 Classification V2 badges, expressive Coach Tutor moods, interactive retry
              drills, and offline IndexedDB Game Library.
            </div>
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <span
              style={{
                padding: "10px 18px",
                borderRadius: "999px",
                background: "#ccfbf1",
                border: "1px solid #5eead4",
                color: "#0f766e",
                fontSize: "17px",
                fontWeight: 700,
              }}
            >
              !! Brilliant Detection
            </span>
            <span
              style={{
                padding: "10px 18px",
                borderRadius: "999px",
                background: "#dbeafe",
                border: "1px solid #93c5fd",
                color: "#1d4ed8",
                fontSize: "17px",
                fontWeight: 700,
              }}
            >
              Coach Tutor + Voice
            </span>
            <span
              style={{
                padding: "10px 18px",
                borderRadius: "999px",
                background: "#0f172a",
                color: "#ffffff",
                fontSize: "17px",
                fontWeight: 700,
              }}
            >
              Offline WASM &amp; Native
            </span>
          </div>
        </div>

        {/* Right: Stylised Liquid Glass Board Card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            padding: "22px",
            borderRadius: "28px",
            background: "rgba(255, 255, 255, 0.88)",
            border: "1px solid rgba(203, 213, 225, 0.9)",
            boxShadow: "0 24px 54px -14px rgba(13, 148, 136, 0.25)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              width: "344px",
              height: "344px",
              borderRadius: "16px",
              overflow: "hidden",
              border: "2px solid #cbd5e1",
            }}
          >
            {boardSquares.map((sq, idx) => (
              <div
                key={idx}
                style={{
                  width: "85px",
                  height: "85px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  background: sq.isBrilliant
                    ? "#fef08a"
                    : sq.isLight
                      ? "#f1f4f8"
                      : "#8ca3b7",
                  fontSize: "48px",
                }}
              >
                {sq.hasKnight ? <KnightSvg color="#ffffff" size={50} /> : sq.hasKing ? <KingSvg size={50} /> : null}
                {sq.isBrilliant && (
                  <div
                    style={{
                      position: "absolute",
                      top: "6px",
                      right: "6px",
                      width: "26px",
                      height: "26px",
                      borderRadius: "999px",
                      background: "#0d9488",
                      color: "#ffffff",
                      fontSize: "13px",
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    !!
                  </div>
                )}
              </div>
            ))}
          </div>
          <div
            style={{
              marginTop: "14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "16px",
              fontWeight: 700,
              color: "#0f172a",
            }}
          >
            <span>10. Nxb5!!</span>
            <span style={{ color: "#0d9488" }}>97.5% Accuracy</span>
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
