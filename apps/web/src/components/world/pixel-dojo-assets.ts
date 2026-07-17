import manifest from "../../../public/world/pixel-dojo/manifest.json";
import type { ZoneId } from "./zone-config";

export type PixelDojoAssetCategory =
  | "tileset"
  | "structure"
  | "character"
  | "ui"
  | "effect";

export type PixelDojoAssetGrid = {
  tileSize: 16;
  scale: number;
  filter: "nearest";
  mipmaps: false;
};

export type PixelDojoAssetManifestEntry = {
  id: string;
  category: PixelDojoAssetCategory;
  file: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  sheetColumns: number;
  sheetRows: number;
  scale: number;
  anchor: { x: number; y: number };
  collision:
    | { type: "none" }
    | { type: "rect"; x: number; y: number; width: number; height: number };
  animation: { frames: number; fps: number; loop: boolean };
  zones: ZoneId[];
};

export type PixelDojoAssetPalette = Record<string, string>;

type PixelDojoManifest = {
  version: number;
  grid: PixelDojoAssetGrid;
  palette: PixelDojoAssetPalette;
  assets: PixelDojoAssetManifestEntry[];
};

const pixelDojoManifest = manifest as PixelDojoManifest;

export const PIXEL_DOJO_ASSET_ROOT = "/world/pixel-dojo" as const;
export const PIXEL_DOJO_ASSET_GRID = pixelDojoManifest.grid;
export const PIXEL_DOJO_ASSET_PALETTE = pixelDojoManifest.palette;
export const PIXEL_DOJO_ASSET_MANIFEST = pixelDojoManifest.assets;

/**
 * Validates the production asset contract at module load time. Keeping this
 * next to the manifest makes malformed hand-authored metadata fail early in
 * development instead of producing misaligned Phaser textures at runtime.
 */
export function validatePixelDojoAssetManifest(
  assets: readonly PixelDojoAssetManifestEntry[] = PIXEL_DOJO_ASSET_MANIFEST,
): void {
  for (const asset of assets) {
    if (!asset.file.startsWith(`${PIXEL_DOJO_ASSET_ROOT}/`)) {
      throw new Error(`Pixel dojo asset escapes its public root: ${asset.file}`);
    }
    if (
      asset.frameWidth % PIXEL_DOJO_ASSET_GRID.tileSize !== 0 ||
      asset.frameHeight % PIXEL_DOJO_ASSET_GRID.tileSize !== 0
    ) {
      throw new Error(`Pixel dojo frame is not aligned to the 16px grid: ${asset.id}`);
    }
    if (!Number.isInteger(asset.scale) || asset.scale < 1) {
      throw new Error(`Pixel dojo asset scale must be a positive integer: ${asset.id}`);
    }
    if (asset.animation.frames !== asset.frameCount) {
      throw new Error(`Pixel dojo animation/frame count mismatch: ${asset.id}`);
    }
    if (
      asset.anchor.x < 0 ||
      asset.anchor.x > 1 ||
      asset.anchor.y < 0 ||
      asset.anchor.y > 1
    ) {
      throw new Error(`Pixel dojo anchor must be normalized: ${asset.id}`);
    }
  }
}

validatePixelDojoAssetManifest();
