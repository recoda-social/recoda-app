import type { Database } from "../lib/db.ts";
import { findSharedPost } from "./repository.ts";

/** リンクプレビューに出す内容。 */
export type LinkPreview = {
  title: string;
  description: string;
};

/**
 * リンクプレビューの画像。どの投稿でも Recoda のアイコンにする。
 * ジャケットは使わない。Apple Developer Program License Agreement 3.3.6(D) が、MusicKit のアートワークを再生から切り離して使うことを禁じているため。
 */
const PREVIEW_IMAGE_PATH = "/recoda-icon.png";

const DESCRIPTION_MAX = 100;

/** 共有済みでない投稿（共有していない、非公開、削除、非表示、存在しない）に出す、共通のカード。 */
export const DEFAULT_LINK_PREVIEW: LinkPreview = {
  title: "Recoda",
  description: "Music is passed on in words.",
};

const truncate = (text: string, max: number) => {
  const chars = Array.from(text.replaceAll(/\s+/g, " ").trim());
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : chars.join("");
};

/**
 * 共有済みの投稿のリンクプレビューを作る。共有済みでなければ共通のカードを返し、投稿の有無を明かさない。
 * DB の読み出しに失敗したときは Error を返す。
 */
export async function getLinkPreview({ db, postId }: { db: Database; postId: string }) {
  const post = await findSharedPost({ db, postId });
  if (post instanceof Error) {
    return post;
  }
  if (!post) {
    return DEFAULT_LINK_PREVIEW;
  }
  const song = post.song ? [post.song.title, post.song.artistName].filter(Boolean).join(" / ") : "";
  return {
    title: `${post.author.name}さんの感想${song ? ` — ${song}` : ""}`,
    description: truncate(post.content, DESCRIPTION_MAX),
  };
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/**
 * SPA の index.html に、リンクプレビューのメタタグと noindex を入れる。
 * 元の <title> と description は置き換える。どの投稿のページも検索エンジンには載せない（ADR 0028）。
 */
export function injectLinkPreview({
  html,
  preview,
  url,
}: {
  html: string;
  preview: LinkPreview;
  url: string;
}) {
  const image = new URL(PREVIEW_IMAGE_PATH, url).href;
  const tags = [
    `<title>${escapeHtml(preview.title)}</title>`,
    `<meta name="description" content="${escapeHtml(preview.description)}" />`,
    `<meta name="robots" content="noindex" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:site_name" content="Recoda" />`,
    `<meta property="og:title" content="${escapeHtml(preview.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(preview.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:card" content="summary" />`,
  ].join("\n    ");
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/i, "")
    .replace(/<\/head>/i, `  ${tags}\n  </head>`);
}
