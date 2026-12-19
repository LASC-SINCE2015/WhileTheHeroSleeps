# 勇者が寝たあとで

スマホで遊ぶ、1試合10分前後のターン制・非対称の対戦ゲームです。プレイヤーは NPC 側と魔王軍側に分かれ、自分では操作できない「勇者」を、応援と罠で奪い合います。

開発中です。いまは、CPUを相手に1人で遊ぶ（どちらの陣営も選べます）か、1台の端末を2人で交互に使って対戦できます（キャラは固定。オンライン対戦は未実装）。

## 手元で遊ぶ

ES モジュールを使うので、Web サーバー経由で開きます。たとえばリポジトリの一番上で次を実行し、ブラウザで http://localhost:8768/ を開きます。

```
python -m http.server 8768 --bind 127.0.0.1 --directory game
```

## 公開のしかた

`master` にプッシュ（マージ）すると、GitHub Actions が試験を実行し、成功したら `game/` を GitHub Pages に公開します。公開先は https://lasc-since2015.github.io/WhileTheHeroSleeps/ です。

- 初回だけ、リポジトリの **Settings → Pages → Build and deployment → Source** を「**GitHub Actions**」にします。
- 公開のたびに、`game/js/config.js` の `VERSION` の末尾を 1 増やします（初回は 0.1.0 のまま）。
- 公開が失敗したときは、Actions の実行画面で **Re-run failed jobs** を押します。公開（deploy）だけがやり直され、試験とアップロード（build）はやり直しません。

## フォルダ構成

| フォルダ | 内容 |
|---|---|
| [spec/](spec/README.md) | 仕様書（何を作るか） |
| [design/](design/README.md) | 設計書（どう作るか） |
| [game/](game/) | ゲーム本体 |
| [testing/](testing/README.md) | 確認内容（テスト計画）と確認結果 |
| [assets_src/](assets_src/README.md) | 絵の元ファイルと、生成に使ったプロンプト |
| [tools/](tools/README.md) | 開発用スクリプト |
| [.github/workflows/](.github/workflows/pages.yml) | GitHub Pages への公開（GitHub Actions） |

## ブランチ

- `master` … 公開用
- `develop` … 開発中のまとめ先
- `feature_XXX` … 機能ごとの作業ブランチ（`develop` から切る）
