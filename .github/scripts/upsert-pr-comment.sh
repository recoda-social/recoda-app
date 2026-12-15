#!/usr/bin/env bash
# PR に、印（HTML のコメント）を付けたコメントを 1 つだけ置く。同じ印のコメントがあれば書き換え、なければ作る。
# 本文は標準入力から読む。環境変数 GH_TOKEN・GH_REPO・PR が必要。
# gh pr comment --edit-last は、ワークフローが付けた最後のコメントを書き換えるので、ワークフローごとのコメントを分けられない。
# 使い方: bash .github/scripts/upsert-pr-comment.sh <印の名前> < body.md
set -euo pipefail

marker="<!-- $1 -->"
body="$marker
$(cat)"

id=$(gh api "repos/$GH_REPO/issues/$PR/comments" --paginate \
  --jq ".[] | select(.body | startswith(\"$marker\")) | .id" | head -n 1)

if [ -n "$id" ]; then
  gh api -X PATCH "repos/$GH_REPO/issues/comments/$id" -f body="$body" > /dev/null
else
  gh api "repos/$GH_REPO/issues/$PR/comments" -f body="$body" > /dev/null
fi
