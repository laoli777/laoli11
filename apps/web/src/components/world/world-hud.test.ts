import { describe, expect, it } from "vitest";
import {
  WORLD_HUD_CSS_VARS,
  WORLD_HUD_SAFE_AREAS,
  getWorldHudSafeAreas,
} from "./world-hud";

describe("world HUD", () => {
  it("exposes the pixel dojo palette as CSS variables", () => {
    expect(WORLD_HUD_CSS_VARS).toMatchObject({
      "--world-hud-cedar": "#7c4a2d",
      "--world-hud-cedar-dark": "#3b2417",
      "--world-hud-bamboo": "#5f7f3a",
      "--world-hud-parchment": "#e8d8b8",
      "--world-hud-indigo": "#1f2a44",
      "--world-hud-vermilion": "#c95c3d",
      "--world-hud-lantern": "#f2c46d",
      "--world-hud-focus": "#f2c46d",
    });
  });

  it("keeps safe areas usable across viewport sizes", () => {
    expect(getWorldHudSafeAreas(540)).toEqual(WORLD_HUD_SAFE_AREAS);
    expect(getWorldHudSafeAreas(1080)).toEqual({ top: 112, bottom: 144 });
    expect(getWorldHudSafeAreas(0)).toEqual(WORLD_HUD_SAFE_AREAS);
  });
});
