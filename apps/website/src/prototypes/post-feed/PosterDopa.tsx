import { artwork, similarPosts } from "./data";
import { BudouxText } from "../../landing/BudouxText";
import { Chrome, SlideActions, ScrollHint } from "./Shared";
import { useActiveSlide } from "./use-active-slide";
import { useEdgeColor } from "./use-edge-color";
import { useArtworkMotion } from "../dopa-reel/artwork-motion";
import { useReelPlayback } from "../dopa-reel/reel-playback";
import type { ReelProps } from "../dopa-reel/reel-playback";

const posts = similarPosts;

/** ダブルタップのいいね。スライドの中のいいねボタンが押されていなければ押す。 */
function likeIn(target: EventTarget) {
  if (!(target instanceof Element)) {
    return;
  }
  const button = target.closest("section")?.querySelector('.pf-action[aria-pressed="false"]');
  if (button instanceof HTMLButtonElement) {
    button.click();
  }
}

/** Poster+: Poster のベタ塗りと特大の文字に、Dopa のジャケットの動き（脈打つ・光・拍で光がふくらむ・ダブルタップ）を足したもの。 */
export function PosterDopa({ audio, palette, hero, onClose, start }: ReelProps) {
  const { scrollerRef, active, seen } = useActiveSlide(start);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  const current = palette((posts[active] ?? posts[0])?.song.artworkUrl ?? "");
  useEdgeColor(current.pop);
  const { pulseRefs, glowRefs, fxRef, onTap } = useArtworkMotion(audio, active, [
    current.ink,
    ...current.vivid,
  ]);

  return (
    <div
      className="pf-root poster poster-dopa"
      style={{ "--pop": current.pop, "--ink": current.ink }}
    >
      <Chrome count={posts.length} active={active} onClose={() => onClose(active)} />
      <div ref={scrollerRef} className="pf-scroller">
        {posts.map((post, i) => (
          <section
            key={post.id}
            data-index={i}
            data-seen={seen.has(i) || undefined}
            className="pf-slide poster-slide"
          >
            <div className="poster-body">
              <div className="pd-stage">
                <div
                  ref={(el) => {
                    glowRefs.current[i] = el;
                  }}
                  className="pd-glow"
                />
                <div
                  ref={(el) => {
                    pulseRefs.current[i] = el;
                  }}
                  className="pd-pulse"
                  onPointerUp={(e) => onTap(e, () => likeIn(e.currentTarget))}
                >
                  <img
                    className={`poster-sticker pd-sticker${hero && i === active ? " dr-hero" : ""}`}
                    src={artwork(post.song.artworkUrl, 400)}
                    alt={`${post.song.title} のジャケット`}
                    width={400}
                    height={400}
                    draggable={false}
                  />
                </div>
              </div>
              <p className="poster-quote">
                <BudouxText text={post.content} />
              </p>
              <div className="poster-foot">
                <div className="poster-song">
                  <strong>{post.song.title}</strong>
                  <span>{post.song.artistName}</span>
                </div>
                <span className="poster-author">{post.author}</span>
              </div>
            </div>
            <SlideActions post={post} className="poster-actions" />
            {i === 0 ? <ScrollHint show={seen.size === 1} className="pf-hint" /> : null}
          </section>
        ))}
      </div>
      <div ref={fxRef} className="dr-fx" aria-hidden="true" />
    </div>
  );
}
