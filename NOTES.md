# 夜嚎荒原 — 實作備忘（remix 自 Manus Showcase「穴居人對決荒野」）

## 專案
- 目錄 /home/ubuntu/nightwail，Three.js + TS + Vite（pnpm）。資源 id wdp_af82fe316462f20d728dc8df，blueprint gbp_6fb43ecffa1b354788bec453 rev2 已核准（assetProduction=ai_generated_fast，riggingAndAnimation=true，無線上功能）。
- 原始專案解壓於 /home/ubuntu/game_src/extracted（src/ public/ scripts/ 已複製進專案；art/ 474MB 原始參考未複製）。
- 已移除 caveman 專屬模組（camp/harvest/creatures/game/player/camera/ui/scenery/nodes/tracks/gadgets/lab…），保留 engine/*、noise、props、fx、colliders、materials、terrain（皆已改寫或擴充）。
- public/ 內保留：models/env（megakit 樹木等）、audio（amb/layers/music/sfx）、ui、vfx、fonts。manifest.json 仍為舊清單，需改寫。
- 音效：沿用 caveman mp3（roar_beast→殭屍吼、hit_light→擊中、player_hurt、steps、roar_boss、creature_down 等），槍聲/換彈/爆炸以 WebAudio 合成。
- 視覺：夜雨、月光、體素化低多邊形風格，vertex color 程序化道具。

## 已完成
- src/game/terrain.ts：7 生物群系（forest/grass/lake/hills/mountain/city/desert），CITY pad、BOSS_ARENA、PATHS、POI、weightsAt/regionAt/zombie 相關查詢。
- src/game/materials.ts：夜間 terrain/water/sky 著色器（星星、雲、雨滴漣漪、濕地反光）。
- src/game/fx.new.ts → 需 mv 成 fx.ts（粒子池、曳光、貼花、爆炸、震動）。
- src/game/colliders.new.ts → 需 mv（圓形 + AABB 盒碰撞）。
- src/game/propsExtra.ts：松樹、建築 A/B/C/D、街燈、車骸、貨櫃、油桶、木箱、沙袋、圍籬、護欄、公車、瞭望塔、仙人掌、骸骨、加油站、警示牌、帳篷、雪岩、衛星天線。
- src/game/world.ts：地形網格+群系著色、水面、天空、撒植被、城市街區、商店、Boss 競技場、地標、InstancedMesh 道具、爆炸掀飛、射線命中（地形步進/道具圓柱/建築 AABB）。
- src/game/data.ts：10 種武器、彈藥、道具、4 種殭屍、Boss、商店價格。
- src/game/camera.ts：FpsCamera（後座力、搖晃、ADS、直式 FOV）。
- src/game/player.ts：FPS 控制器（體力、地形速度、碰撞、受傷/治療）。

## 待辦
1. weapons.ts：視角武器模型（10 種）、射擊/換彈/散佈/後座、火箭/手榴彈/燃燒瓶/核彈投擲物、爆頭、擊退。
2. zombies.ts：程序化人形骨架模型（4 種）、AI（巡遊/察覺/追擊/攻擊/硬直/死亡）、生成器（區域密度、夜晚加劇）、掉落。
3. boss.ts：守夜者模型、三種攻擊（震地衝擊波/衝撞/召喚屍群）、血條、擊殺獎勵。
4. loot.ts：掉落與拾取（彈藥/血包/手榴彈/資源/金錢）。
5. shop.ts：商品隨機刷新、買賣、UI 資料。
6. weather.ts：雨滴（Points）、閃電、濕度、霧。
7. map.ts：小地圖 canvas、大地圖（探索迷霧）、地標。
8. game.ts：總控（模式、存檔、HUD 更新、Boss 觸發、觸控）。
9. ui/ui.ts + styles/main.css：繁中 HUD、背包、商店、地圖、暫停、死亡、標題。
10. main.ts / index.html / manifest.json / tuning.ts / config.ts / save 擴充。
11. tests（地形/存檔/武器規則）+ smoke。
12. 3D 模型生成（Fast，P1，texture fast，pbr false，purpose gamedev，輸出到 assets/models/*.glb）＋ rigging/animate（已核准）→ 整合。
13. 分享準備（favicon/OG）、build、checkpoint。

## 重要規則
- 遊戲語言固定 zh-TW；HUD 用 HTML/CSS；移動端觸控。
- 不可直接覆寫既有檔案：先寫 *.new.ts 再 mv。
- 建造流程：pnpm build → scripts/smoke.mjs；存檔用 GAME_RUNTIME save-threejs.mjs（見 game-threejs-assets.md）。
- GAME_RUNTIME=/home/ubuntu/.manus-addons/manus-webdev-sha-40be68e0907e9050/runtime/game-dev
