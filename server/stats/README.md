# 対戦結果の受け口

決着した試合の要約を集めて、キャラごとの勝ち負けを見るための仕組みです。Cloudflare Workers と D1 で動きます。

| 物 | 名前 |
|---|---|
| Worker | `wths-stats`（`https://wths-stats.lasc-k2-since2015.workers.dev`） |
| D1 | `wths-stats`（表は `schema.sql`） |

## 流れ

1. ゲームは決着の画面を出すときに、`summarizeMatch`（`game/js/core/match.js`）の要約にバージョンを足して、`CONFIG.STATS_URL` に 1 回だけ送る
2. Worker は中身を調べて、おかしなものは捨て、1 試合 1 行で D1 に保存する。公開版（`https://lasc-since2015.github.io`）から届いたものは `source='site'`、それ以外（手元の試験など）は `source='other'`
3. 集計は `/`（表のページ）と `/stats`（JSON）。`?mode=duo`（2人対戦）、`?mode=cpu`（CPU戦）、`?version=0.1.9`、`?source=other` で絞れる

## たまりすぎないように

- D1 は無料プランだと、1 つのデータベースが 500MB まで（アカウント全体で 5GB）。1 試合は約 210 バイト（能力の回数は `s8n3` のような短い文字列で入れる）
- 新しい方から 170 万試合（約 360MB）だけを残し、それより古い試合は自動で消す。消すのは 1,000 試合ごとに 1 回で、1 回に約 1,000 試合
- 件数を変えるときは `worker.js` の `MAX_ROWS`（Worker の変数 `MAX_ROWS` を設定すれば、そちらが優先）

## 送るもの・送らないもの

- 送る：対戦の種類（CPU戦でどちらの陣営を持ったか、2人対戦か）、両陣営の顔ぶれ、勝敗、ターン数、決着時の勇者の HP、ルルの復活を使ったか、キャラごと・能力の種類ごとの回数（応援や妨害・干渉・壁・ワープ・足止め縄。0.1.11 までは合計回数だけ）、バージョン
- 送らない：名前、端末の情報、罠の場所、作戦の中身
- Worker は IP アドレスを保存しない（Cloudflare を通るので、Cloudflare には届く）

## 読み方の注意

- キャラの勝ち負けは、そのキャラが出た試合の陣営の勝ち負け。キャラが固定のうちは、陣営の数字と同じになる
- CPU 戦は CPU の強さが混ざるので、2人対戦と分けて見る
- 誰でも送れる受け口なので、いたずらで数字が動くことはありうる

## 変えるとき

- `worker.js` を変えたら、Cloudflare の `wths-stats` に上げ直す（D1 は `DB` という名前でつなぐ）
- 新しいキャラは、`worker.js` の `NAMES` に表示名、`CHAR_SKILLS` に能力の名前を足す（足さなくても id や種類の名前のまま数える）
- 新しい種類の能力は、`SKILLS`・`SKILL_NAMES`・`CODES` に足す（足さないと、その要約は受け取らない）
- 試験：`node testing/stats/worker.test.mjs`（Node.js 22 以上。D1 の代わりに SQLite を使う）
