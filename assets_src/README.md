# 絵の元ファイル (assets_src)

画像生成（Gemini）で作った絵の元ファイルです。背景は単色で、変換のときに透明にします。

| フォルダ | 内容 | ゲームで使う場所 | 変換後 |
|---|---|---|---|
| `chibi/` | デフォルメした全身（ミナ・リコ・ルル・ドグマ・ミミック・ヴェルグ・勇者）、眠る勇者のテント（`tent`）、NPC が隠れる岩の張りぼて（`hide_left` / `hide_right`。目の向きが違う） | 盤のコマ、キャラの選択ボタン、タイトル | `game/assets/chibi/` |
| `chars/` | 能力を使ったときに出す絵（6人） | 結果の再生で、盤に重ねて表示 | `game/assets/cutin/` |
| `stage/` | 洞窟ステージ（床・岩・扉・昼と夜の背景。`cave_bg` は描き直しの元で、ゲームでは使わない） | 盤の床、壁、ボス部屋の扉、画面の背景 | `game/assets/stage/` |

## 変換のしかた

絵を追加・差し替えたら、リポジトリの一番上で次を実行し、表示された URL をブラウザで開きます。

```
node tools/convert_art.js
```

能力の絵を追加したキャラは、`game/js/ui/art.js` の `CUTINS` に id を足します。

## 決まり

- 文字・ロゴを入れない。実在の人物や作品に似せない。
- 背景は緑一色。緑の体や服のキャラは青一色。
- 盤用のデフォルメは、どのキャラもかわいい姿にし、露出や体型を強調しない。
- 能力の絵は、大人のキャラだけを色気のある表現にしてよい。衣装を着た範囲にとどめる。
- 子どもや、子どもに見えるキャラ（リコ・ルル）は、性的に描かない。かっこよさ、きれいさで見せる。
- ステージの絵は、上に置くコマや文字が見やすい明るさにする。

## 使ったプロンプト

### 能力の絵：ミナ

2 段階で作りました。

1. 新しく生成（写真映えする質感の元の絵）

   > Generate an image. A stunning, photogenic character portrait for a premium fantasy RPG mobile game. Highly polished semi-realistic 3D animated-film look: lifelike soft skin shading, glossy detailed hair strands, richly textured fabric, large expressive sparkling eyes, warm cinematic studio lighting with gentle depth. Not flat, no thick cartoon outlines. Original character: a beautiful, cheerful young adult woman, the poster girl of a village inn who is secretly very strong: flowing chestnut-brown ponytail tied with a red ribbon, confident bright smile, cream blouse with rolled-up sleeves, deep red laced apron dress, effortlessly balancing a heavy round wooden tray on one hand. Chest-up portrait, face large and centered so it stays readable as a small round icon, whole head and ponytail inside the frame with a small margin. The background must be a single flat solid pure green (#00FF00) chroma key backdrop with no shadows, no gradient, and no green light reflected on the character. Square 1:1. No text, no letters, no numbers, no logo, no watermark.

2. 1 の絵を添付して描き直し（衣装と表情の変更）

   > Generate an image. Edit the attached fictional game character: keep the same face, same brown ponytail with red ribbon, the same photogenic semi-realistic 3D animated-film look and warm cinematic lighting. Make her design clearly more glamorous and alluring. She is an adult woman in her mid twenties with a curvy hourglass figure. Outfit: off-shoulder cream peasant blouse with a low sweetheart neckline showing cleavage, and a tight deep-red laced corset bodice that lifts and emphasizes her full bust. Pose: leaning slightly toward the viewer, playful wink and a charming confident smile. Tasteful fantasy game fan-service, fully clothed, no nudity. Composition: waist-up, centered, her whole head, both arms, both hands and the whole round wooden tray must be completely inside the frame with a clear margin on all sides. Background: single flat solid pure green (#00FF00) chroma key, no shadows, no gradient, no green light reflected on her. Square 1:1. No text, no letters, no numbers, no logo, no watermark.

   （お盆の左端は、少し画面の外に切れています。）

### 盤のコマ：ミナ（絵柄の見本。添付なし）

> Generate an image. A cute super-deformed (chibi) full-body figurine for a fantasy RPG board game, glossy 3D animated-film material like a high quality collectible toy, soft studio lighting. Character: the friendly poster girl of a village inn who is secretly very strong. Brown ponytail with a big red ribbon, cream long-sleeved blouse with a modest round collar, deep red apron dress, brown boots, cheerful open smile, lifting a small round wooden tray above one hand. Big head, tiny body, about 2.5 heads tall. Full body from hair to shoes, standing, facing the viewer, centered, everything completely inside the frame with a margin, bold simple silhouette readable at very small size. Background: single flat solid pure green (#00FF00) chroma key, no floor, no cast shadow, no gradient, no green light on the character. Square 1:1. No text, no letters, no numbers, no logo, no watermark.

日本語の意味：ファンタジー RPG のボードゲーム用の、かわいいデフォルメの全身フィギュア。宿屋の看板娘。大きな頭と小さな体（約 2.5 頭身）。丸い襟の控えめな服。背景は緑一色。

### 盤のコマ：ほかの 6 体（上の絵を添付）

どれも、次の前置きと終わりの文の間に、キャラの説明を入れました。

- 前置き：`Generate an image. Same figurine style, material, lighting, chibi proportions and framing as the attached image, but a completely different character:`
- 終わり：`Full body, standing, facing the viewer, centered, everything inside the frame with a margin. Background: single flat solid pure green (#00FF00), no floor, no cast shadow. Square 1:1. No text, no letters, no logo, no watermark.`

| キャラ | 説明の文 |
|---|---|
| リコ | a nimble young apprentice thief with short silver-blue hair, a dark navy hood and long navy scarf, brown leather gloves and boots, playful wink, holding up a big brass key. |
| ルル | a tiny gentle spirit who guards save points in a fantasy RPG, long flowing pale golden hair, a long white dress with gold trim, a soft golden halo ring, holding a glowing faceted golden crystal in both hands, calm kind smile.（輪郭に光のにじみを付けない指定を追加） |
| ドグマ | a burly orc captain from a fantasy RPG, green skin, small white tusks, iron shoulder armor, brown leather belt and boots, holding a chunky wooden club on one shoulder, confident gruff grin, lovable not scary.（背景は青 `#0000FF`） |
| ミミック | a mischievous living treasure chest monster ... a wooden chest with gold metal bands and a lock, lid open like a big mouth with rounded white teeth and a long pink tongue, two glowing yellow eyes inside the dark opening, two stubby little feet. Cute and cheeky, not scary.（人間ではないことを明記） |
| ヴェルグ | a charming demon king figurine from a cozy fantasy RPG, an adult man, dark purple hair, two curved black horns, pale lavender skin, black high-collared cape with red lining, arms crossed, small smug smile. |
| 勇者 | the young hero of a retro fantasy RPG, a boy adventurer with messy golden-brown hair, a blue tunic, short red cape, brown boots, a small round shield and a short toy-like sword on his back, innocent determined smile. |

### 盤のコマ：追加の 6 人とカエル（まだ作っていない。ミナの盤用の絵を添付して使う案）

上と同じ前置きと終わりの文の間に入れます。絵ができるまでは、ゲームでは頭文字の丸いコマ（カエルは仮の顔）を出しています。できたら `chibi/` に `pru` `paka` `yomi` `ishi` `gob` `nene` `frog` の名前で置き、`game/js/ui/art.js` の `PIECES` に id を足します。

| キャラ | 説明の文 |
|---|---|
| ぷる | a round, wobbly blue slime monster with a glossy jelly body, big shiny eyes and a happy open smile, small droplet-shaped tuft on top, sturdy and bouncy like it could hug and protect someone. Cute, not scary.（人間ではないことを明記） |
| パカ（行商人） | a cheerful young adult traveling merchant from a fantasy RPG, brown bandana and a patched travel cloak, a huge wooden backpack stuffed with goods, holding up a small wooden treasure chest with both hands, friendly salesperson grin. |
| ヨミ | a kind old fortune-teller grandmother from a fantasy RPG, small and hunched, long grey hair in a bun, purple shawl with star patterns, round spectacles, holding a glowing crystal ball, mysterious knowing smile. |
| イシ | a small, sturdy stone golem from a fantasy RPG made of rounded grey boulders with moss patches, glowing amber eyes, thick arms, holding a rock above its head, calm and dependable expression. Cute, not scary. |
| ゴブ | a sleepy night-shift goblin from a fantasy RPG, green skin, big pointy ears, a striped knitted cap, a worn work apron, carrying a wooden crate on his shoulder, tired but mischievous grin.（背景は青 `#0000FF`） |
| ネネ | an apprentice witch from a fantasy RPG, an adult young woman, oversized pointed black hat, short purple cape, holding a bubbling round potion flask with a slightly worried, clumsy smile. Modest outfit. |
| カエル（カエル化したNPC） | a cute round green frog with big glossy eyes, pink cheeks and a small crown-like tuft, sitting and looking surprised. Cute, simple silhouette.（背景は青 `#0000FF`） |

### 能力の絵：ほかの 5 人（それぞれの盤用の絵を添付）

前置き：`Generate an image. Use the attached chibi figurine only as a design reference (...). Create a stunning, photogenic special-skill illustration for a fantasy RPG in a highly polished semi-realistic 3D animated-film look with dramatic cinematic lighting, normal (not chibi) proportions.` 終わりは、盤用と同じ単色の背景と「文字を入れない」の指定です。

| キャラ | 指定した内容 |
|---|---|
| リコ | a young apprentice thief ... fully covering practical leather adventurer outfit. heroic dynamic action pose, sharp confident eyes and a clever grin, thrusting a brass skeleton key toward the viewer, scarf swirling. Wholesome, cool, all-ages. |
| ルル | a small gentle fairy-like spirit who guards save points, modest long white robe. floating gracefully, hair flowing upward, both hands raising a brilliant golden crystal, calm sacred smile. Pure, majestic, all-ages. |
| ドグマ | a muscular orc captain. dynamic low-angle pose, swinging the heavy club with a confident battle grin.（背景は青） |
| ミミック | the mimic leaping toward the viewer with its lid wide open, tongue whipping, gold coins flying, mischievous glowing eyes. |
| ヴェルグ | a handsome adult demon king. commanding pose, one hand reaching toward the viewer as if casting a spell, cape billowing. |

### ステージ（添付なし）

| 絵 | 指定した内容 |
|---|---|
| cave_floor | the floor of a fantasy RPG cave seen exactly from directly above. packed earth and smooth worn flat stones, warm sandy-brown and grey, evenly lit, low contrast and calm. no walls, objects, characters or grid lines. |
| cave_rock | one chunky pile of dark grey-brown cave rocks that blocks the way, compact square shape, slightly raised top-down angle.（背景は緑） |
| boss_door | the ominous boss room door, heavy arched double door of dark wood and iron with a glowing red gem, in a stone arch, front view.（背景は緑） |
| cave_bg | vertical 9:16, inside a mysterious cave at night, rocks and stalactites framing the edges, torches and glowing blue crystals, the central area dark and uncluttered for UI and text. |

### 昼と夜の背景、テント、岩の張りぼて

| 絵 | 添付 | 指定した内容 |
|---|---|---|
| cave_day | cave_bg | Edit the attached image. 同じ洞窟・角度・構図のまま明るい昼にする。天井に大きな穴を開け、水色の空と白い雲を見せて、金色の日差しを差し込ませる。たいまつは消えるか弱く、水晶の光は控えめ。中央は落ち着かせる。9:16。人物と文字はなし |
| cave_night | cave_day を作ったチャットの続き | Edit the image you just made. 同じ構図のまま、静かな深夜にする。穴からは紺色の星空と三日月、青白い月明かり。水晶は青と紫に光り、小さなたいまつが弱く燃える。9:16。人物と文字はなし |
| tent | chibi/hero | 勇者のコマと同じ質感で、小さな青いテント（赤い縁取りと小さな赤い旗）。入口が開き、赤い毛布にくるまって眠る勇者の頭が見える。盾が立てかけてあり、小さなランタンが灯る。背景は緑一色。Z の記号や文字はなし |
| hide_right | stage/cave_rock（色と質感の参考） | 段ボールと紙で作った、手作りと分かる岩の張りぼて。テープ、段ボールの縁、支えの棒。のぞき穴から大きな目が出て、横をうかがう（できた絵の瞳は画面の右向き）。下から小さな足が見える。背景は緑一色 |
| hide_left | hide_right を作ったチャットの続き | Edit the image you just made. 形や位置はすべて同じまま、瞳だけを画面の左向きにする |

## まだない絵

- タイトルの絵、勝ちの場面（NPC 側・魔王軍）
- 弁当・宝箱・セーブの光の絵（いまはコードで描くアイコン）
