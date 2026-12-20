export const CONFIG = {
  VERSION: '0.1.10',
  // 結果を自動で進める間隔（ミリ秒）。最初の画面だけ長めにする
  PLAYBACK_FIRST_MS: 2000,
  PLAYBACK_STEP_MS: 1200,
  // 能力の絵を出す出来事は、長めに止める
  PLAYBACK_CUTIN_MS: 2800,
  // 夜明けと日暮れは、空の色と姿が変わり終わるまで止める（css の時間と合わせる）
  PLAYBACK_SKY_MS: 3400,
  // コマが 1 マス歩くのにかける時間。2 マス歩いても、次の出来事までに終わる長さにする
  WALK_STEP_MS: 440,
  // 決着した試合の要約（顔ぶれ・勝敗・ターン数など）を送る先。空にすると送らない
  STATS_URL: 'https://wths-stats.lasc-k2-since2015.workers.dev/match'
};
