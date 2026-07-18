import {
  PIXEL_DOJO_ASSET_GRID,
  PIXEL_DOJO_ASSET_MANIFEST,
  type PixelDojoAssetManifestEntry,
} from "./pixel-dojo-assets";

export type PixelDojoPreloadEntry = {
  key: string;
  url: string;
  frameConfig: {
    frameWidth: number;
    frameHeight: number;
    margin: number;
    spacing: number;
  };
};

export type PixelDojoSpriteConfig = {
  key: string;
  frame: number;
  scale: number;
  origin: { x: number; y: number };
};

export type PixelDojoSpritePlacement = {
  assetId: string;
  frame: number;
  x: number;
  y: number;
  depth: number;
};

function keyForAsset(asset: PixelDojoAssetManifestEntry) {
  return `pixel-dojo-${asset.id.replace(/^dojo-/, "")}`;
}

export function claimTextureKeyOnce(queuedKeys: Set<string>, key: string): boolean {
  if (queuedKeys.has(key)) return false;
  queuedKeys.add(key);
  return true;
}

function findAsset(assetId: string) {
  const asset = PIXEL_DOJO_ASSET_MANIFEST.find((entry) => entry.id === assetId);
  if (!asset) throw new Error(`Unknown pixel dojo asset: ${assetId}`);
  return asset;
}

export function buildPixelDojoPreloadEntries(
  assets: readonly PixelDojoAssetManifestEntry[] = PIXEL_DOJO_ASSET_MANIFEST,
): PixelDojoPreloadEntry[] {
  return assets.map((asset) => ({
    key: keyForAsset(asset),
    url: asset.file,
    frameConfig: {
      frameWidth: asset.frameWidth,
      frameHeight: asset.frameHeight,
      margin: 0,
      spacing: 0,
    },
  }));
}

export function buildPixelDojoSpriteConfig(
  assetId: string,
  frame: number,
): PixelDojoSpriteConfig {
  const asset = findAsset(assetId);
  if (!Number.isInteger(frame) || frame < 0 || frame >= asset.frameCount) {
    throw new Error(`Pixel dojo frame out of range: ${assetId}:${frame}`);
  }
  return {
    key: keyForAsset(asset),
    frame,
    scale: asset.scale,
    origin: asset.anchor,
  };
}

export function buildPixelDojoLobbySpritePlan(): PixelDojoSpritePlacement[] {
  return [
    { assetId: "dojo-architecture", frame: 5, x: 480, y: 496, depth: 4 },
    { assetId: "dojo-architecture", frame: 3, x: 94, y: 362, depth: 3 },
    { assetId: "dojo-architecture", frame: 3, x: 862, y: 362, depth: 3 },
    { assetId: "dojo-architecture", frame: 1, x: 82, y: 442, depth: 4 },
    { assetId: "dojo-architecture", frame: 1, x: 878, y: 442, depth: 4 },
    { assetId: "dojo-atmosphere", frame: 0, x: 82, y: 422, depth: 5 },
    { assetId: "dojo-atmosphere", frame: 0, x: 878, y: 422, depth: 5 },
  ];
}

type PixelDojoLoader = {
  spritesheet: (
    key: string,
    url: string,
    frameConfig: PixelDojoPreloadEntry["frameConfig"],
  ) => void;
};

type PixelDojoTextureManager = {
  exists: (key: string) => boolean;
  get: (key: string) => { setFilter?: (filter: number) => void };
};

export function loadPixelDojoSpritesheets(
  loader: PixelDojoLoader,
  textures?: PixelDojoTextureManager,
  queuedKeys?: Set<string>,
) {
  for (const entry of buildPixelDojoPreloadEntries()) {
    if (
      !textures?.exists(entry.key) &&
      (!queuedKeys || claimTextureKeyOnce(queuedKeys, entry.key))
    ) {
      loader.spritesheet(entry.key, entry.url, entry.frameConfig);
    }
  }
}

export function configurePixelDojoTextureFiltering(
  textures: PixelDojoTextureManager,
) {
  const nearestFilter = 1;
  for (const entry of buildPixelDojoPreloadEntries()) {
    if (textures.exists(entry.key)) textures.get(entry.key).setFilter?.(nearestFilter);
  }
  return PIXEL_DOJO_ASSET_GRID.filter;
}
