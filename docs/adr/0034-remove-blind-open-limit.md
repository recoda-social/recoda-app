# ブラインド CD の開封回数の上限をやめる

ログインしているユーザーは、ブラインド CD を回数の制限なく開封できるようにする。mobile の Paywall と、上限に達したときの web の案内をやめる。未ログインのお試し（1 枚まで）は残す。

## この決定による影響

- API の `GET /api/posts/blind/quota`、`POST /api/posts/:id/blind-open`、`POST /api/admin/blind-quota/reset` を削除した。
- 月額プラン（[ADR 0030](0030-premium-plan-with-better-auth-stripe.md)）は、増やす対象の回数が無くなったので、画面から辿れない。API の課金のコードと DB の表は残している。web の申し込みと管理の画面は削除した。
- mobile から RevenueCat の SDK を外した。
- `blind_opens` の表は残すが、読み書きしない。
