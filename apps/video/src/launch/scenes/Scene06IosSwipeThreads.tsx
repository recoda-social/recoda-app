import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BubbleStack } from "../components/ios-ui/BubbleStack";
import { ChatColumn } from "../components/ios-ui/ChatColumn";
import { COLORS, IOS_THREADS } from "../data/script";

export function Scene06IosSwipeThreads() {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();

  // S06 spans 105 frames (3.50s) — 120 BPM Beat-Locked (15f/beat, starts at 615f = Bar 1 Beat 2):
  //   0f   (615f, Beat 2): Snappy swipe Thread 1 -> Thread 2 (settles ~11f)
  //   15f  (630f, Beat 3): Thread 2 blue reply pops on exact beat
  //   45f  (660f, Bar 2 Beat 1): Snappy swipe Thread 2 -> Thread 3 (settles ~56f)
  //   60f  (675f, Bar 2 Beat 2): Heart Tapback pops on exact beat
  //   75f  (690f, Bar 2 Beat 3): Thread 3 blue reply pops on exact beat
  //   95..105f: Crisp fade-out landing cleanly on Bar 3 Beat 1 (720f = 24.00s)
  const swipe1 = spring({
    frame,
    fps,
    config: { damping: 22, stiffness: 260, mass: 0.65 },
  });

  const swipe2 =
    frame >= 45
      ? spring({
          frame: frame - 45,
          fps,
          config: { damping: 22, stiffness: 260, mass: 0.65 },
        })
      : 0;

  const exitOpacity = interpolate(frame, [95, 105], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitShiftY = interpolate(frame, [95, 105], [0, -14], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const totalOffset = -(swipe1 + swipe2) * width;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.white, overflow: "hidden" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          width: width * 3,
          height: "100%",
          opacity: exitOpacity,
          transform: `translate3d(${totalOffset}px, ${exitShiftY}px, 0)`,
        }}
      >
        {/* Thread 1 (outgoing left) */}
        <div style={{ width, height: "100%", flexShrink: 0 }}>
          <ChatColumn verticalAlign="center">
            <BubbleStack thread={IOS_THREADS[0]} instant playTapFrame={0} />
          </ChatColumn>
        </div>

        {/* Thread 2 (short blue reply lands on exact Beat 3 after swipe settles) */}
        <div style={{ width, height: "100%", flexShrink: 0 }}>
          <ChatColumn verticalAlign="center">
            <BubbleStack
              thread={IOS_THREADS[1]}
              firstBubbleFrame={0}
              secondBubbleFrame={0}
              outgoingFrame={15}
            />
          </ChatColumn>
        </div>

        {/* Thread 3 (Heart Tapback on Beat 2 + blue reply on Beat 3) */}
        <div style={{ width, height: "100%", flexShrink: 0 }}>
          <ChatColumn verticalAlign="center">
            <BubbleStack
              thread={IOS_THREADS[2]}
              firstBubbleFrame={45}
              secondBubbleFrame={45}
              tapbackFrame={60}
              outgoingFrame={75}
            />
          </ChatColumn>
        </div>
      </div>
    </AbsoluteFill>
  );
}
