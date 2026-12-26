# ブラインド CD の開封回数の上限をやめる

ログインしているユーザーは、ブラインド CD を回数の制限なく開封できるようにする。mobile の Paywall と、上限に達したときの web の案内をやめる。未ログインのお試し（1 枚まで）は残す。

## この決定による影響

- API の `GET /api/posts/blind/quota`、`POST /api/posts/:id/blind-open`、`POST /api/admin/blind-quota/reset` を削除した。
- 開封回数を増やす月額プランは、増やす対象の回数が無くなったので、`main` に入れる前にやめた。web と mobile の画面、API の Stripe と RevenueCat のコード、課金の DB の表とマイグレーションを削除した。
- `blind_opens` の表は残すが、読み書きしない。
