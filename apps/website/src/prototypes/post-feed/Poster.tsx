import { artwork, similarPosts } from "./data";
import { BudouxText } from "../../landing/BudouxText";
import { Chrome, SlideActions, ScrollHint } from "./Shared";
import { useActiveSlide } from "./use-active-slide";
import { useEdgeColor } from "./use-edge-color";
import { useReelPlayback } from "../dopa-reel/reel-playback";
import type { ReelProps } from "../dopa-reel/reel-playback";

const posts = similarPosts;
const heroClass = (base: string, on: boolean) => (on ? `${base} dr-hero` : base);

function PosterHead({ src, title, hero }: { src: string; title: string; hero: boolean }) {
  return (
    <div className="poster-head">
      <img
        className={heroClass("poster-sticker", hero)}
        src={src}
        alt={`${title} のジャケット`}
        width={400}
        height={400}
      />
    </div>
  );
}

/** Poster: 画面全体を 1 色のベタ塗りにして、感想を特大の文字で載せる。色と文字が主役。 */
export function Poster({ audio, palette, hero, onClose, start }: ReelProps) {
  const { scrollerRef, active, seen } = useActiveSlide(start);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  const current = palette((posts[active] ?? posts[0])?.song.artworkUrl ?? "");
  useEdgeColor(current.pop);

  return (
    <div className="pf-root poster" style={{ "--pop": current.pop, "--ink": current.ink }}>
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
              <PosterHead
                src={artwork(post.song.artworkUrl, 400)}
                title={post.song.title}
                hero={hero && i === active}
              />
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
    </div>
  );
}
