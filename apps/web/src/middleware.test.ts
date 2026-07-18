import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "./middleware";

describe("auth middleware", () => {
  it.each([
    "/assets/kenney/roguelike-rpg-pack/Spritesheet/roguelikeSheet_transparent.png",
    "/world/pixel-dojo/manifest.json",
  ])("allows public Phaser assets without a session: %s", (pathname) => {
    const response = middleware(
      new NextRequest(`http://localhost:3000${pathname}`),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("still redirects protected pages without a session", () => {
    const response = middleware(
      new NextRequest("http://localhost:3000/teacher"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });
});
