-- 対戦結果の要約を 1 試合 1 行で持つ。名前・端末・IP アドレスは持たない
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,          -- 受け取った日時（UTC）
  source TEXT NOT NULL,              -- 'site'（公開版から）か 'other'（手元の試験など）
  version TEXT NOT NULL,             -- ゲームのバージョン
  mode TEXT NOT NULL,                -- 'solo-npc' / 'solo-demon' / 'duo'
  npc TEXT NOT NULL,                 -- NPC 側の顔ぶれ（キャラ id をカンマでつなぐ）
  demon TEXT NOT NULL,               -- 魔王軍の顔ぶれ
  winner TEXT NOT NULL,              -- 'npc' / 'demon' / 'draw'
  turns INTEGER NOT NULL,
  hp INTEGER NOT NULL,               -- 決着時の勇者の HP
  revive INTEGER NOT NULL,           -- ルルの復活を使ったか（0 / 1）
  abilities TEXT NOT NULL            -- キャラごとの能力の回数（JSON）
);
CREATE INDEX IF NOT EXISTS matches_source_version ON matches (source, version);
