import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "../post-feed/picker.css";

/** プロトタイプの案を切り替えるピッカー（.claude/skills/prototype/PICKER.md のとおり）。 */
export function ProtoPicker({
  names,
  current,
  onSelect,
  onReplay,
  visible,
}: {
  names: ReadonlyArray<string>;
  current: number;
  onSelect: (index: number) => void;
  onReplay: () => void;
  /** false のときは見た目だけ隠す（キーでの切り替えは効く）。本番と同じ画面で見たい場面に使う。 */
  visible: boolean;
}) {
  const [ready, setReady] = useState(false);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const highlightRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const move = () => {
      const el = itemRefs.current[current];
      const hl = highlightRef.current;
      if (!el || !hl) {
        return;
      }
      hl.style.width = el.offsetWidth + "px";
      hl.style.transform = `translateX(${el.offsetLeft}px)`;
      // 幅に収まらず横にスクロールするとき、選んだ案が見えるところまで送る。
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, visible]);

  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const num = Number.parseInt(e.key, 10);
      if (num >= 1 && num <= names.length) {
        onSelect(num - 1);
      } else if (e.key === "ArrowRight") {
        onSelect((current + 1) % names.length);
      } else if (e.key === "ArrowLeft") {
        onSelect((current - 1 + names.length) % names.length);
      } else if (e.key === "r" || e.key === "R") {
        onReplay();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [current, names.length, onSelect, onReplay]);

  return (
    <nav
      className="proto-picker"
      aria-label="Prototype variants"
      data-position="top"
      data-ready={ready || undefined}
      style={visible ? undefined : { display: "none" }}
    >
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {names.map((name, i) => (
        <button
          key={name}
          ref={(el) => {
            itemRefs.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === current || undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => onSelect(i)}
        >
          {name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)"
        onClick={onReplay}
      >
        ↻
      </button>
    </nav>
  );
}
