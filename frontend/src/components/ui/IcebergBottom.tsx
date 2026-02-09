/* Flipped iceberg drip bottom — reusable across pages */
const DRIPS = [
  { left: "3%", w: "2px", h: "80px", o: 0.3 },
  { left: "8%", w: "3px", h: "100px", o: 0.2 },
  { left: "14%", w: "1.5px", h: "60px", o: 0.25 },
  { left: "19%", w: "2.5px", h: "85px", o: 0.18 },
  { left: "25%", w: "2px", h: "110px", o: 0.25 },
  { left: "31%", w: "1.5px", h: "70px", o: 0.2 },
  { left: "37%", w: "3px", h: "95px", o: 0.3 },
  { left: "42%", w: "2px", h: "75px", o: 0.18 },
  { left: "48%", w: "2.5px", h: "105px", o: 0.25 },
  { left: "53%", w: "1.5px", h: "72px", o: 0.2 },
  { left: "58%", w: "3px", h: "100px", o: 0.3 },
  { left: "63%", w: "2px", h: "65px", o: 0.18 },
  { left: "69%", w: "2.5px", h: "90px", o: 0.25 },
  { left: "74%", w: "1.5px", h: "115px", o: 0.2 },
  { left: "80%", w: "2px", h: "80px", o: 0.3 },
  { left: "85%", w: "3px", h: "100px", o: 0.18 },
  { left: "90%", w: "2px", h: "68px", o: 0.25 },
  { left: "95%", w: "1.5px", h: "88px", o: 0.2 },
]

export function IcebergBottom() {
  return (
    <div
      style={{
        width: "100%",
        flexShrink: 0,
        pointerEvents: "none",
        position: "relative",
        background: "#000000",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "50px",
          overflow: "visible",
          transform: "scaleY(-1)",
        }}
      >
        {/* Bright white edge line */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: "100%",
            height: "3px",
            background: "rgba(255, 255, 255, 0.6)",
            filter: "blur(2px)",
          }}
        />
        {/* White glow halo */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: "100%",
            height: "30px",
            background:
              "linear-gradient(to top, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.05) 60%, transparent 100%)",
            filter: "blur(6px)",
          }}
        />
        {/* Soft white wash */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: "100%",
            height: "100%",
            background:
              "linear-gradient(to top, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 30%, transparent 70%)",
            filter: "blur(12px)",
          }}
        />
        {/* Drip streaks */}
        {DRIPS.map((drip, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              bottom: 0,
              left: drip.left,
              width: drip.w,
              height: drip.h,
              background: `linear-gradient(to top, rgba(255, 255, 255, ${drip.o}) 0%, rgba(255, 255, 255, ${drip.o * 0.5}) 40%, transparent 100%)`,
              filter: "blur(4px)",
            }}
          />
        ))}
      </div>
    </div>
  )
}
