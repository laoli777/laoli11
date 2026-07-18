import type { ZoneId } from "./zone-config";

/**
 * Shared pixel-art colours for the 静心代码道场 visual layer.
 *
 * Values are kept as Phaser-compatible RGB integers so drawing helpers can
 * pass them directly to Graphics.fillStyle/lineStyle without conversion.
 */
export const PIXEL_DOJO_PALETTE = {
  cedar: 0x7c4a2d,
  cedarDark: 0x3b2417,
  bamboo: 0x5f7f3a,
  moss: 0x6b7f45,
  parchment: 0xe8d8b8,
  stone: 0x8d8a7b,
  indigoShadow: 0x1f2a44,
  vermilion: 0xc95c3d,
  lantern: 0xf2c46d,
  water: 0x3e8192,
} as const;

export const PIXEL_DOJO_ZONE_ACCENTS = {
  lobby: {
    accent: PIXEL_DOJO_PALETTE.vermilion,
    floor: PIXEL_DOJO_PALETTE.stone,
  },
  workstations: {
    accent: PIXEL_DOJO_PALETTE.water,
    floor: PIXEL_DOJO_PALETTE.cedar,
  },
  "collab-room": {
    accent: PIXEL_DOJO_PALETTE.moss,
    floor: PIXEL_DOJO_PALETTE.cedar,
  },
  "review-station": {
    accent: PIXEL_DOJO_PALETTE.lantern,
    floor: PIXEL_DOJO_PALETTE.parchment,
  },
  "agent-lab": {
    accent: PIXEL_DOJO_PALETTE.bamboo,
    floor: PIXEL_DOJO_PALETTE.cedar,
  },
} as const satisfies Record<ZoneId, { accent: number; floor: number }>;

export type PixelDojoZoneAccent =
  (typeof PIXEL_DOJO_ZONE_ACCENTS)[keyof typeof PIXEL_DOJO_ZONE_ACCENTS];
