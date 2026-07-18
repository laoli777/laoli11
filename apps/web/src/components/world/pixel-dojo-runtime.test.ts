import { describe, expect, it } from "vitest";
import {
  buildPixelDojoPreloadEntries,
  buildPixelDojoLobbySpritePlan,
  buildPixelDojoSpriteConfig,
  claimTextureKeyOnce,
} from "./pixel-dojo-runtime";

describe("pixel dojo runtime assets", () => {
  it("queues a shared texture key only once per Phaser game", () => {
    const queuedKeys = new Set<string>();

    expect(claimTextureKeyOnce(queuedKeys, "roguelike-tiles")).toBe(true);
    expect(claimTextureKeyOnce(queuedKeys, "roguelike-tiles")).toBe(false);
    expect([...queuedKeys]).toEqual(["roguelike-tiles"]);
  });

  it("creates one nearest-filtered spritesheet preload entry per production asset", () => {
    const entries = buildPixelDojoPreloadEntries();

    expect(entries).toHaveLength(5);
    expect(entries.map((entry) => entry.key)).toEqual([
      "pixel-dojo-ground",
      "pixel-dojo-architecture",
      "pixel-dojo-character",
      "pixel-dojo-status-icons",
      "pixel-dojo-atmosphere",
    ]);
    expect(entries.every((entry) => entry.frameConfig.frameWidth === 16)).toBe(true);
    expect(entries.every((entry) => entry.frameConfig.frameHeight === 16)).toBe(true);
  });

  it("maps a manifest asset to a stable frame and display scale", () => {
    expect(buildPixelDojoSpriteConfig("dojo-architecture", 7)).toEqual({
      key: "pixel-dojo-architecture",
      frame: 7,
      scale: 3,
      origin: { x: 0.5, y: 1 },
    });
  });

  it("keeps the lobby's authored sprite accents on the canonical 960x540 grid", () => {
    expect(buildPixelDojoLobbySpritePlan()).toEqual([
      { assetId: "dojo-architecture", frame: 5, x: 480, y: 496, depth: 4 },
      { assetId: "dojo-architecture", frame: 3, x: 94, y: 362, depth: 3 },
      { assetId: "dojo-architecture", frame: 3, x: 862, y: 362, depth: 3 },
      { assetId: "dojo-architecture", frame: 1, x: 82, y: 442, depth: 4 },
      { assetId: "dojo-architecture", frame: 1, x: 878, y: 442, depth: 4 },
      { assetId: "dojo-atmosphere", frame: 0, x: 82, y: 422, depth: 5 },
      { assetId: "dojo-atmosphere", frame: 0, x: 878, y: 422, depth: 5 },
    ]);
  });
});
