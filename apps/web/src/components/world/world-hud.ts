import { PIXEL_DOJO_PALETTE } from "./pixel-dojo-theme";

export const WORLD_HUD_SAFE_AREAS = {
  top: 56,
  bottom: 72,
} as const;

/** Shared CSS palette for the DOM HUD and the pixel dojo visual layer. */
export const WORLD_HUD_CSS_VARS = {
  "--world-hud-cedar": `#${PIXEL_DOJO_PALETTE.cedar.toString(16).padStart(6, "0")}`,
  "--world-hud-cedar-dark": `#${PIXEL_DOJO_PALETTE.cedarDark.toString(16).padStart(6, "0")}`,
  "--world-hud-bamboo": `#${PIXEL_DOJO_PALETTE.bamboo.toString(16).padStart(6, "0")}`,
  "--world-hud-moss": `#${PIXEL_DOJO_PALETTE.moss.toString(16).padStart(6, "0")}`,
  "--world-hud-parchment": `#${PIXEL_DOJO_PALETTE.parchment.toString(16).padStart(6, "0")}`,
  "--world-hud-stone": `#${PIXEL_DOJO_PALETTE.stone.toString(16).padStart(6, "0")}`,
  "--world-hud-indigo": `#${PIXEL_DOJO_PALETTE.indigoShadow.toString(16).padStart(6, "0")}`,
  "--world-hud-vermilion": `#${PIXEL_DOJO_PALETTE.vermilion.toString(16).padStart(6, "0")}`,
  "--world-hud-lantern": `#${PIXEL_DOJO_PALETTE.lantern.toString(16).padStart(6, "0")}`,
  "--world-hud-water": `#${PIXEL_DOJO_PALETTE.water.toString(16).padStart(6, "0")}`,
  "--world-hud-focus": `#${PIXEL_DOJO_PALETTE.lantern.toString(16).padStart(6, "0")}`,
  "--world-hud-live": "#b7d7a8",
  "--world-hud-muted": "#c7bfa8",
} as const;

export function getWorldHudSafeAreas(viewportHeight: number) {
  const normalizedHeight = Number.isFinite(viewportHeight) && viewportHeight > 0
    ? viewportHeight
    : 540;
  const scale = normalizedHeight / 540;
  return {
    top: Math.round(WORLD_HUD_SAFE_AREAS.top * scale),
    bottom: Math.round(WORLD_HUD_SAFE_AREAS.bottom * scale),
  };
}

/** Backwards-compatible name for existing callers. */
export const scaleHudSafeAreas = getWorldHudSafeAreas;
