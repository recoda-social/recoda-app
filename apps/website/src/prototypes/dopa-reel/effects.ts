const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

const HEART_PATH =
  "M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z";

/** ダブルタップした場所に、大きなハートとジャケットの色の粒を飛ばす。 */
export function heartBurst(
  layer: HTMLElement,
  x: number,
  y: number,
  colors: ReadonlyArray<string>,
  reduce: boolean,
) {
  const heart = document.createElement("div");
  heart.className = "dr-burst-heart";
  heart.style.left = x + "px";
  heart.style.top = y + "px";
  heart.innerHTML = `<svg viewBox="0 0 24 24" width="96" height="96"><path d="${HEART_PATH}" fill="currentColor"/></svg>`;
  layer.append(heart);
  const tilt = Math.random() * 24 - 12;
  const heartAnim = reduce
    ? heart.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], {
        duration: 500,
        easing: "ease",
      })
    : heart.animate(
        [
          { opacity: 0, transform: `translate(-50%, -50%) scale(0.6) rotate(${tilt}deg)` },
          {
            opacity: 1,
            transform: `translate(-50%, -50%) scale(1.18) rotate(${tilt}deg)`,
            offset: 0.22,
          },
          {
            opacity: 1,
            transform: `translate(-50%, -50%) scale(1) rotate(${tilt}deg)`,
            offset: 0.45,
          },
          { opacity: 0, transform: `translate(-50%, -110%) scale(0.9) rotate(${tilt}deg)` },
        ],
        { duration: 800, easing: EASE_OUT },
      );
  heartAnim.onfinish = () => heart.remove();
  if (reduce) {
    return;
  }
  const count = 12;
  for (let i = 0; i < count; i++) {
    const dot = document.createElement("span");
    dot.className = "dr-burst-dot";
    dot.style.left = x + "px";
    dot.style.top = y + "px";
    dot.style.background = colors[i % colors.length] ?? "#fff";
    const size = 6 + Math.random() * 8;
    dot.style.width = size + "px";
    dot.style.height = size + "px";
    layer.append(dot);
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 70 + Math.random() * 70;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const anim = dot.animate(
      [
        { opacity: 1, transform: "translate(-50%, -50%) scale(0.6)" },
        {
          opacity: 1,
          transform: `translate(calc(-50% + ${dx * 0.8}px), calc(-50% + ${dy * 0.8}px)) scale(1)`,
          offset: 0.55,
        },
        {
          opacity: 0,
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 24}px)) scale(0.5)`,
        },
      ],
      { duration: 650 + Math.random() * 200, easing: EASE_OUT, delay: 40 },
    );
    anim.onfinish = () => dot.remove();
  }
}

/** 拍に合わせて、ジャケットの外へ輪を広げる。 */
export function ripple(el: HTMLElement) {
  el.animate(
    [
      { opacity: 0.7, transform: "scale(1)" },
      { opacity: 0, transform: "scale(1.28)" },
    ],
    { duration: 560, easing: EASE_OUT },
  );
}

/** ボタンのアイコンをぽんと弾ませる。 */
export function pop(el: HTMLElement) {
  el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.3)", offset: 0.35 },
      { transform: "scale(1)" },
    ],
    { duration: 320, easing: EASE_OUT },
  );
}
