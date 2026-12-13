# 夜嚎荒原：模型素材候選核對

更新日期：2026-12-13。素材庫快照：`catalog-20260924-japan-characters-scene-removal-v1`。

## 槍械

- 遊戲素材庫資產：**FPS Guns and Shooting Range**，https://3dassets.dev/packs/fps-weapon-set-and-firing-range
- 發佈 metadata 宣告 CC0-1.0（逐檔明示授權）、可商用，無需署名；收錄 105 個 GLB。預覽是黑灰色、低多邊形的手槍與步槍，造型比目前方盒程序模型更完整，但並非寫實 PBR 視覺。
- 後續只擷取對應既有遊戲武器種類的 GLB，避免把靶場、重複附件與未用道具整包加入場景。

## 房屋／建築

- 遊戲素材庫資產：**Haunted House and Ghost Hunting Kit**，https://3dassets.dev/packs/paranormal-investigation-house
- 發佈 metadata 宣告 CC0-1.0（逐檔明示授權）、可商用，無需署名；收錄 117 個 GLB。預覽展示門、窗、牆板、屋頂等現代房屋模組，單片風格偏簡化，較適合挑取建築外牆與屋頂部件組合，不宜宣稱為寫實完整房屋資產。

## 有骨架的殭屍

- 遊戲素材庫資產：**Castle of the Dead Original Enemy Cast**。metadata 宣告 CC0-1.0，授權範圍包含原創內容及 CC0 上游內容；同時註明任何繼承的 Unlicense 來源貢獻仍保留原授權，需保留其來源／元資料。證據包括 https://creativecommons.org/publicdomain/zero/1.0/ 和 MakeHuman 資產授權文件 https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.ASSETS.md 。
- Metadata 描述 12 個動畫獨立 GLB；整個 ZIP 約 483,534,336 bytes，單一 `Characters/Models/zombie.glb` 約 22.5 MB。預覽顯示一般殭屍為綠膚、背心與褲裝的遊戲人物外觀，其他模型包括食屍鬼、骷髏與超自然生物。視覺比方盒人形細緻，但整體屬 stylized/game-ready，不是照片級寫實。
- 此資產包尚待下載與核實該 zombie GLB 實際骨架、AnimationClip 名稱與地面軸向；不可只憑套件宣傳先稱已實測動畫。

## 風格／範圍決策

使用者明確選擇免費網路模型 GLB，並要求殭屍綁骨、能移動與動作；目前的免費動畫候選比 Mint 的寫實靜態殭屍更能滿足骨架動畫，但犧牲部分寫實度。先檢查免費 CC0 候選模型本體與動畫，再盡量選最接近使用者目標的成員；不使用付費生成、不依賴需要登入 Sketchfab 的下載。

既有 Quaternius Stylized Nature MegaKit 樹木／植被 GLB 位於 `public/models/env/`，`CREDITS.md` 記錄 CC0；目前 manifest 有列出但場景程式未消費，應優先重用而非重複下載。
