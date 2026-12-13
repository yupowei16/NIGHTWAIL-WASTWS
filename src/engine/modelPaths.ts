/** Prefix static asset paths with Vite's deployment base so project sites work below a repository path. */
const ASSET_BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
export const assetUrl = (path: string): string => `${ASSET_BASE}${path.replace(/^\/+/, '')}`

/** Stable asset addresses registered in assets.lock.json; keep their hash names unchanged. */
const CDN = assetUrl('/manus-storage/public/game/sha256')

export const ZOMBIE_CAST = `${CDN}/b2c01bb919bfcae1fa7a07c8feafab17e9b8f7336531f74c8f157ceec612731a.glb`

export const WEAPON_MODELS = {
  pistol: `${CDN}/fd36a48747b99c15382e0f7615f54e51c7c5bfe388446054a1c4154c7f3d6b36.glb`,
  rifle: `${CDN}/d653589d1d772766dfa42a5062149dc56f5d5c388f4ce0668dbda336ce2f8726.glb`,
  shotgun: `${CDN}/2623235958ecbc37c925e89037aef4fa8ce528e4fa74dd6ece703559a24f91b0.glb`,
  smg: `${CDN}/648f6bef7553bc0d4c56c3d65fd39a1f466754ae7161530e923e700b1c579990.glb`,
  revolver: `${CDN}/8577b1c45d0eabf484345e17a633003e2062d17a4f0f1b99857f09b3ba51fefa.glb`,
} as const

export const HOUSE_PARTS = {
  wall: `${CDN}/a8143dd11adbfa7d0c5dd719e55364f5346d3691584684bed4691d414b490253.glb`,
  corner: `${CDN}/35b6e60be907d86c002bce75374aad9ed3dd1c5aa501dd0ccecc75fb2a829f44.glb`,
  window: `${CDN}/86a22ee66c8a69798cdeef5f57dd645b849c0da9212780c246abdf4102562119.glb`,
  door: `${CDN}/f92aa0218a889a2531873d186fac1612346903f76652a049cf87ba15d0b77b63.glb`,
  porch: `${CDN}/7b19c3e1727c0c88d25664a798aa2047760f16ce7da4e66a16e5e47446d0a4f2.glb`,
  roofSlope: `${CDN}/2d9e78853a59c9e5851da2fc9a96f8deb26afbf68ebb6d8ba422087fcafa70a0.glb`,
  roofRidge: `${CDN}/9075945c440d4347136de3824895e195ec98b568f1bb5fb67cf1c2e3efa621e4.glb`,
  gableEnd: `${CDN}/190c86df9c04328b977354365eef4a905cf1ad446d5705417cfd7f1fe3446df4.glb`,
  floor: `${CDN}/60e87e9b512606f93214aad0bf732a18116270695cec9c5a8e1643571391a60a.glb`,
} as const
