import { AbsoluteFill } from "remotion";
import { headingFont } from "../theme";
import { RecodaMark } from "../ui/chat";

/** 締め：黒地にモノクロのロックアップ（マーク＋ワードマーク）。v4 準拠でぼかしなしで即座に出し、3.7 秒止める。 */
export function Lockup() {
  return (
    <AbsoluteFill
      style={{ alignItems: "center", justifyContent: "center", backgroundColor: "#000" }}
    >
      <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
        <RecodaMark size={86} color="#f2f2f4" />
        <span
          style={{
            fontFamily: headingFont,
            fontSize: 98,
            fontWeight: 700,
            lineHeight: 1,
            letterSpacing: "-0.03em",
            color: "#f2f2f4",
          }}
        >
          Recoda
        </span>
      </div>
    </AbsoluteFill>
  );
}
