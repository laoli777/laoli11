import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildNpcProviderOrder,
  chatNpc,
  isNpcLlmConfigured,
  type NpcLlmProvider,
} from "../src/modules/memory/llm/npc-llm-adapter";

describe("npc llm adapter", () => {
  const originalDeepSeekKey = process.env.DEEPSEEK_API_KEY;
  const originalArkKey = process.env.ARK_API_KEY;

  afterEach(() => {
    if (originalDeepSeekKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = originalDeepSeekKey;
    if (originalArkKey === undefined) delete process.env.ARK_API_KEY;
    else process.env.ARK_API_KEY = originalArkKey;
  });

  it("keeps the persona provider first and the other model as fallback", () => {
    expect(buildNpcProviderOrder("deepseek")).toEqual(["deepseek", "doubao"]);
    expect(buildNpcProviderOrder("doubao")).toEqual(["doubao", "deepseek"]);
  });

  it("falls back from DeepSeek to Doubao without exposing credentials", async () => {
    process.env.DEEPSEEK_API_KEY = "deepseek-test-key";
    process.env.ARK_API_KEY = "ark-test-key";
    const attempts: NpcLlmProvider[] = [];
    const invoke = vi.fn(async (provider: NpcLlmProvider) => {
      attempts.push(provider);
      if (provider === "deepseek") throw Object.assign(new Error("failed"), { status: 503 });
      return { content: "豆包备用回复", provider, model: "doubao-test" };
    });

    await expect(
      chatNpc([{ role: "user", content: "你好" }], "deepseek", invoke),
    ).resolves.toMatchObject({ content: "豆包备用回复", provider: "doubao" });
    expect(attempts).toEqual(["deepseek", "doubao"]);
  });

  it("reports whether at least one NPC provider is configured", () => {
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.ARK_API_KEY;
    expect(isNpcLlmConfigured()).toBe(false);
    process.env.DEEPSEEK_API_KEY = "deepseek-test-key";
    expect(isNpcLlmConfigured()).toBe(true);
  });
});
