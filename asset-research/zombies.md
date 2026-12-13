# 夜嚎荒原：免費殭屍 GLB 資產核對

更新日期：2026-12-13

## 使用者目標

殭屍外觀需要更精緻、偏真實；明確要求使用網路上免費取得的高細節 GLB 匯入遊戲。使用者無法登入 Sketchfab，因此已放棄需要 Sketchfab 登入才能下載的方案，改採免登入 CC0 資產。

## 已選來源：Mint CC0 寫實殭屍角色

Mint 的免費恐怖角色系列聲明模型以 CC0 1.0 Universal 發佈，可免費商用、修改與重新散布，無需署名或帳號；模型頁提供直接 GLB 下載。CC0 法律文本：https://creativecommons.org/publicdomain/zero/1.0/

1. Realistic Zombie Man
   - 商品頁：https://mint.gg/free-3d-models/realistic-zombie-man
   - GLB 下載：https://mint.gg/free-3d-models/download/realistic-zombie-man
   - 19,762 三角面、1.5 MB、1 mesh / 1 material、3 張內嵌 PBR 貼圖（base color、metallic-roughness、normal），約 0.868 × 1.9 × 0.367 m。
   - 頁面標為 Realistic；免費、CC0、免登入。
   - 靜態網格：無骨架、權重或動畫 clip。
2. Zombie Office Worker
   - 商品頁：https://mint.gg/free-3d-models/zombie-office-worker
   - GLB 下載：https://mint.gg/free-3d-models/download/zombie-office-worker
   - 19,800 三角面、1.6 MB、1 mesh / 1 material、3 張內嵌 PBR 貼圖，0.993 × 1.9 × 0.82 m。
   - 頁面標為 Realistic；免費、CC0、免登入。
   - 靜態網格：無骨架、權重或動畫 clip。
3. Zombie Woman Character
   - 商品頁：https://mint.gg/free-3d-models/zombie-woman-character
   - GLB 下載：https://mint.gg/free-3d-models/download/zombie-woman-character
   - 19,638 三角面、1.9 MB、1 mesh / 1 material、3 張內嵌 PBR 貼圖，1.01 × 1.89 × 0.603 m。
   - 頁面標為 Realistic；免費、CC0、免登入。
   - 靜態網格：無骨架、權重或動畫 clip。

上述三款 GLB 已從其官方下載 URL 成功下載並完成 glTF 2.0 容器檢查。來源頁也清楚揭露由 Mint Modeler 生成，並由 Mint 將作品置於 CC0；此次只下載現成資產，沒有付費生成或外部帳號登入。

## 比較後未採用

- Polyy.AI「[FREE] 3D Zombies Pack」：https://polyyai.itch.io/3d-zombies-pack 。CC0；75 MB ZIP；16 個 GLB，每隻約 7.3k–19.8k tris、52-bone rig、5 個 idle/shamble/drag/reach/attack clips、1024 貼圖。商品頁 tags 明列 low-poly、stylized，與使用者要求的寫實視覺不符；可作未來動畫版 fallback，但本次優先選寫實外觀。
- Sketchfab Aiden Studios「Zombie (Rigged & Animated)」：https://sketchfab.com/3d-models/zombie-rigged-animated-131688807ad444609ed9b2ed572dc4aa 。19.5k tris、idle/walk/attack/blendshapes、CC BY 4.0；按下載會跳出登入視窗。使用者無法登入，故不再採用。

## 整合考量

既有 `src/engine/assets.ts` 使用 Three.js GLTFLoader，`src/game/zombies.ts` 程序化方塊人形支援基本 AI、命中、受傷、死亡。Mint 模型是單一靜態 mesh，不能用 SkeletonUtils/AnimationMixer 播放未包含的骨架動畫；整合時保留原 AI／碰撞／命中／死亡邏輯，從模型外觀變體與根節點位移／傾斜／步態起伏增加動感，並保留程式化模型作載入失敗 fallback。此方案可大幅改善材質與人形細節，但肢體不會像完整 rigged 模型一樣做獨立骨骼動畫，需在交付說清楚。

新資產應納入已啟用的 Three.js 遊戲資產同步流程、以 stable Storage URL 載入、設定有意義的「殭屍敵人」資產群組，並在 `CREDITS.md` 註明 Mint 及 CC0 來源。