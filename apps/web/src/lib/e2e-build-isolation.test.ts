import { describe, expect, it } from "vitest";
import config from "../../playwright.config";

describe("E2E build isolation", () => {
  it("uses a separate Next.js output directory from the formal Web build", () => {
    const webServer = Array.isArray(config.webServer) ? config.webServer[1] : undefined;
    const command = typeof webServer === "object" && webServer ? webServer.command : "";

    expect(command).toContain("NEXT_DIST_DIR=.next-e2e");
  });
});
