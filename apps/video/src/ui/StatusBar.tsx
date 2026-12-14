import { uiFont } from "../theme";

/** iOS のステータスバー（時刻・電波・Wi-Fi・電池）。 */
export function StatusBar({ ink = "#fff" }: { ink?: string }) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: 54,
        paddingTop: 6,
        paddingInline: "50px 34px",
        fontFamily: uiFont,
        fontSize: 17,
        fontWeight: 600,
        color: ink,
      }}
    >
      <span>21:48</span>
      <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x={i * 4.8}
              y={9 - i * 3}
              width="3.2"
              height={3 + i * 3}
              rx="0.8"
              fill={ink}
            />
          ))}
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="none" aria-hidden="true">
          <path
            d="M1 4.2a10 10 0 0 1 14 0M3.4 6.8a6.6 6.6 0 0 1 9.2 0M5.9 9.3a3 3 0 0 1 4.2 0"
            stroke={ink}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none" aria-hidden="true">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" stroke={ink} strokeOpacity="0.4" />
          <rect x="2.5" y="2.5" width="16" height="8" rx="2" fill={ink} />
          <path
            d="M25 4.5v4"
            stroke={ink}
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
    </div>
  );
}
