set shell := ["bash", "-euo", "pipefail", "-c"]

db_file := "local.db"
db_port := "8080"
db_url := "http://127.0.0.1:" + db_port

# レシピ一覧を表示
default:
    @just --list

# ローカル DB → マイグレーション → API・フロントエンドを一括起動
dev:
    @just _dev "dev"

# ローカル DB → マイグレーション → API・フロントエンドを一括起動（Vite を --host 付きで公開）
dev-host:
    @just _dev "dev:host"

_dev web_script="dev":
    #!/usr/bin/env bash
    set -euo pipefail

    for cmd in turso vp; do
      if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "エラー: '$cmd' が見つかりません。インストールしてから再実行してください。" >&2
        exit 1
      fi
    done

    if [ ! -f "apps/api/.env" ]; then
      echo "警告: apps/api/.env が見つかりません。'cp apps/api/.env.example apps/api/.env' を実行して設定してください。" >&2
    fi

    pids=()

    kill_tree() {
      local pid="$1"
      local child
      for child in $(pgrep -P "$pid" 2>/dev/null || true); do
        kill_tree "$child"
      done
      kill -TERM "$pid" 2>/dev/null || true
    }

    cleanup() {
      trap - INT TERM EXIT
      if [ "${#pids[@]}" -gt 0 ]; then
        echo ""
        echo "停止中..."
        for pid in "${pids[@]}"; do
          if kill -0 "$pid" 2>/dev/null; then
            kill_tree "$pid"
          fi
        done
        wait 2>/dev/null || true
      fi
    }

    on_signal() {
      cleanup
      exit 0
    }

    trap on_signal INT TERM
    trap cleanup EXIT

    echo "[db] turso dev を起動中 ({{db_url}})..."
    turso dev --db-file "{{db_file}}" &
    db_pid=$!
    pids+=("$db_pid")

    ready=0
    for _ in $(seq 1 75); do
      if nc -z 127.0.0.1 "{{db_port}}" 2>/dev/null; then
        ready=1
        break
      fi
      if ! kill -0 "$db_pid" 2>/dev/null; then
        echo "エラー: turso dev の起動に失敗しました。" >&2
        exit 1
      fi
      sleep 0.2
    done

    if [ "$ready" -ne 1 ]; then
      echo "エラー: ローカル DB ({{db_url}}) の起動待機がタイムアウトしました。" >&2
      exit 1
    fi

    echo "[db] マイグレーションを適用中..."
    TURSO_DATABASE_URL="{{db_url}}" TURSO_AUTH_TOKEN="" vp run db#db:migrate

    # API（http://localhost:8787）とフロントエンド（http://localhost:3000）を並列に起動する。
    # 出力の各行に、どちらのパッケージの出力かを付ける（--log labeled）。
    echo "[api, web] バックエンドとフロントエンドを起動中 ({{web_script}})..."
    vp run -F api -F website --parallel --log labeled "{{web_script}}" &
    pids+=("$!")

    wait

# ローカル DB のみ起動
db:
    turso dev --db-file "{{db_file}}"

# ローカル DB にマイグレーションを適用
db-migrate:
    TURSO_DATABASE_URL="{{db_url}}" TURSO_AUTH_TOKEN="" vp run db#db:migrate

# ローカル DB にダミーデータを投入
db-seed:
    TURSO_DATABASE_URL="{{db_url}}" TURSO_AUTH_TOKEN="" vp run db#db:seed

# API のみ起動
api:
    vp run api#dev

# フロントエンドのみ起動
web:
    vp run website#dev

# 同じタグで、staging-app のデプロイ（.github/workflows/testflight.yml）と、ビルドと提出（apps/mobile/.eas/workflows/testflight.yml）が動く。
# ビルド番号は、ビルド前に EAS の今の番号から予測するので、他のビルドが先に走ると、実際の番号とずれる。
# main の先頭に mobile-v<バージョン>-<ビルド番号> のタグを付けて push し、TestFlight に配信する
testflight:
    #!/usr/bin/env bash
    set -euo pipefail
    cd apps/mobile
    version=$(npx expo config --json | jq -er '.version')
    current=$(eas build:version:get -p ios --profile testflight --json | jq -r '.buildNumber // 0')
    tag="mobile-v$version-$((current + 1))"
    git fetch origin main
    read -r -p "origin/main（$(git log -1 --format='%h %s' origin/main)）に $tag を付けて push しますか [y/N] " answer
    [ "$answer" = "y" ] || exit 1
    git tag "$tag" origin/main
    git push origin "$tag"

# http の tailnet の IP（100.x）は iOS の ATS に止められるので、Metro は Tailscale Serve の https（:8443）で公開する。
# EXPO_PACKAGER_PROXY_URL は .env には書けない（Expo は起動時の環境変数からしか読まない）ので、ここで渡す。
# iPhone 実機にビルドして入れる（Metro を tailnet の https で公開し、外出先からも JS を読み込める）
ios-device:
    #!/usr/bin/env bash
    set -euo pipefail
    host=$(tailscale status --self --json 2>/dev/null | jq -r '.Self.DNSName' | sed 's/\.$//')
    if [ -z "$host" ] || [ "$host" = "null" ]; then
      echo "エラー: Tailscale のホスト名を取れませんでした。Tailscale が起動しているか確かめてください。" >&2
      exit 1
    fi
    tailscale serve --bg --https=8443 http://127.0.0.1:8081 >/dev/null 2>&1
    echo "[mobile] 開発用アプリでは https://$host:8443 を開く"
    EXPO_PACKAGER_PROXY_URL="https://$host:8443" vp -C apps/mobile exec expo run:ios --device

# アプリは入れ直さず、Metro だけを tailnet の https（:8443）で起動する。外出先など、iPhone をつなげないときに使う
mobile-start:
    #!/usr/bin/env bash
    set -euo pipefail
    host=$(tailscale status --self --json 2>/dev/null | jq -r '.Self.DNSName' | sed 's/\.$//')
    if [ -z "$host" ] || [ "$host" = "null" ]; then
      echo "エラー: Tailscale のホスト名を取れませんでした。Tailscale が起動しているか確かめてください。" >&2
      exit 1
    fi
    tailscale serve --bg --https=8443 http://127.0.0.1:8081 >/dev/null 2>&1
    echo "[mobile] 開発用アプリでは https://$host:8443 を開く"
    EXPO_PACKAGER_PROXY_URL="https://$host:8443" vp -C apps/mobile exec expo start --dev-client
