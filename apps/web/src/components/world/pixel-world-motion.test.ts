import { describe, expect, it } from "vitest";
import { getAmbientParticleProfile } from "./phaser-scene";

describe("ambient pixel dojo motion", () => {
  it("uses restrained per-zone particle rhythms instead of a constant flood", () => {
    expect(getAmbientParticleProfile("lobby")).toEqual({
      color: "#f2c46d",
      frequency: 1050,
      lifespan: 7200,
      speed: [3, 8],
    });
    expect(getAmbientParticleProfile("workstations")).toEqual({
      color: "#3e8192",
      frequency: 900,
      lifespan: 6800,
      speed: [4, 12],
    });
  });
});
