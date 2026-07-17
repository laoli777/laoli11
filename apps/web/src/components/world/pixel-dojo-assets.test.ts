import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PIXEL_DOJO_ASSET_GRID,
  PIXEL_DOJO_ASSET_MANIFEST,
  PIXEL_DOJO_ASSET_PALETTE,
} from "./pixel-dojo-assets";

describe("pixel dojo production asset contract", () => {
  it("locks the 16px grid to integer nearest-neighbour rendering", () => {
    expect(PIXEL_DOJO_ASSET_GRID).toEqual({
      tileSize: 16,
      scale: 3,
      filter: "nearest",
      mipmaps: false,
    });
  });

  it("exposes one shared palette with transparent pixels reserved", () => {
    expect(PIXEL_DOJO_ASSET_PALETTE.transparent).toBe("#00000000");
    for (const colour of Object.values(PIXEL_DOJO_ASSET_PALETTE)) {
      expect(colour).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
    }
  });

  it("lists the five production asset families with complete frame metadata", () => {
    expect(PIXEL_DOJO_ASSET_MANIFEST.map((asset) => asset.category)).toEqual([
      "tileset",
      "structure",
      "character",
      "ui",
      "effect",
    ]);

    for (const asset of PIXEL_DOJO_ASSET_MANIFEST) {
      expect(asset.file).toMatch(/^\/world\/pixel-dojo\/.+\.(svg|png)$/);
      expect(asset.frameWidth % PIXEL_DOJO_ASSET_GRID.tileSize).toBe(0);
      expect(asset.frameHeight % PIXEL_DOJO_ASSET_GRID.tileSize).toBe(0);
      expect(asset.frameCount).toBeGreaterThan(0);
      expect(Number.isInteger(asset.scale)).toBe(true);
      expect(asset.scale).toBeGreaterThan(0);
      expect(asset.anchor.x).toBeGreaterThanOrEqual(0);
      expect(asset.anchor.x).toBeLessThanOrEqual(1);
      expect(asset.anchor.y).toBeGreaterThanOrEqual(0);
      expect(asset.anchor.y).toBeLessThanOrEqual(1);
      expect(asset.animation.frames).toBe(asset.frameCount);
      expect(asset.collision.type).toMatch(/^(none|rect)$/);
    }
  });

  it("ships every manifest file inside the public asset root", () => {
    for (const asset of PIXEL_DOJO_ASSET_MANIFEST) {
      const relativeFile = asset.file.replace(/^\//, "");
      expect(existsSync(resolve(process.cwd(), "public", relativeFile))).toBe(true);
    }
  });

  it("keeps every sheet crisp, dimensionally aligned, and palette-safe", () => {
    const allowedColours = new Set(
      Object.values(PIXEL_DOJO_ASSET_PALETTE).map((colour) => colour.slice(0, 7).toLowerCase()),
    );

    for (const asset of PIXEL_DOJO_ASSET_MANIFEST) {
      const relativeFile = asset.file.replace(/^\//, "");
      const source = readFileSync(resolve(process.cwd(), "public", relativeFile), "utf8");
      expect(source).toContain('shape-rendering="crispEdges"');
      expect(source).toContain(`width="${asset.frameWidth * asset.sheetColumns}"`);
      expect(source).toContain(`height="${asset.frameHeight * asset.sheetRows}"`);

      const colours = [...source.matchAll(/#[0-9a-f]{6}/gi)].map(([colour]) => colour.toLowerCase());
      expect(colours.length).toBeGreaterThan(0);
      expect(colours.every((colour) => allowedColours.has(colour))).toBe(true);
    }
  });
});
