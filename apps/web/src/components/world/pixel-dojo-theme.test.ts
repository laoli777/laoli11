import { describe, expect, it } from "vitest";
import { PIXEL_DOJO_PALETTE, PIXEL_DOJO_ZONE_ACCENTS } from "./pixel-dojo-theme";

describe("pixel dojo theme", () => {
  it("defines the production palette", () => {
    expect(PIXEL_DOJO_PALETTE).toMatchObject({
      cedar: expect.any(Number),
      bamboo: expect.any(Number),
      moss: expect.any(Number),
      parchment: expect.any(Number),
      indigoShadow: expect.any(Number),
      vermilion: expect.any(Number),
    });
  });

  it("has one accent contract for every stable zone id", () => {
    expect(Object.keys(PIXEL_DOJO_ZONE_ACCENTS).sort()).toEqual([
      "agent-lab",
      "collab-room",
      "lobby",
      "review-station",
      "workstations",
    ]);
  });
});
