import { Logger } from "@nestjs/common";
import OpenAI from "openai";

export type NpcLlmProvider = "deepseek" | "doubao";

export type NpcLlmResult = {
  content: string;
  provider: NpcLlmProvider;
  model: string;
};

type ProviderInvoker = (
  provider: NpcLlmProvider,
  messages: OpenAI.ChatCompletionMessageParam[],
) => Promise<NpcLlmResult>;

const logger = new Logger("NpcLlm");
const clients = new Map<string, OpenAI>();

function providerConfig(provider: NpcLlmProvider) {
  if (provider === "deepseek") {
    return {
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
      model: process.env.DEEPSEEK_MODEL || "deepseek-v4-flash",
    };
  }
  return {
    apiKey: process.env.ARK_API_KEY,
    baseURL: process.env.ARK_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3",
    model: process.env.ARK_MODEL || "doubao-seed-2-1-turbo-260628",
  };
}

function getClient(provider: NpcLlmProvider) {
  const config = providerConfig(provider);
  if (!config.apiKey) {
    throw new Error(`${provider} is not configured`);
  }
  const cacheKey = `${provider}:${config.baseURL}:${config.apiKey.slice(-6)}`;
  const cached = clients.get(cacheKey);
  if (cached) return cached;

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: 15_000,
    // Cross-provider fallback below is the retry path. Avoid spending two
    // full timeout windows on one provider before the alternate model runs.
    maxRetries: 0,
  });
  clients.set(cacheKey, client);
  return client;
}

export function isNpcLlmConfigured() {
  return Boolean(process.env.DEEPSEEK_API_KEY || process.env.ARK_API_KEY);
}

export function buildNpcProviderOrder(
  preferred: NpcLlmProvider,
): NpcLlmProvider[] {
  return preferred === "deepseek"
    ? ["deepseek", "doubao"]
    : ["doubao", "deepseek"];
}

async function invokeNpcProvider(
  provider: NpcLlmProvider,
  messages: OpenAI.ChatCompletionMessageParam[],
): Promise<NpcLlmResult> {
  const config = providerConfig(provider);
  const startedAt = Date.now();
  const response = await getClient(provider).chat.completions.create({
    model: config.model,
    messages,
    max_tokens: 220,
  });
  const content = response.choices[0]?.message?.content?.trim() ?? "";
  if (!content) throw new Error(`${provider} returned an empty response`);

  logger.log(
    `${provider} NPC reply succeeded (model=${config.model}, elapsed=${Date.now() - startedAt}ms)`,
  );
  return { content, provider, model: config.model };
}

export async function chatNpc(
  messages: OpenAI.ChatCompletionMessageParam[],
  preferred: NpcLlmProvider,
  invoke: ProviderInvoker = invokeNpcProvider,
): Promise<NpcLlmResult> {
  const failures: NpcLlmProvider[] = [];
  for (const provider of buildNpcProviderOrder(preferred)) {
    if (!providerConfig(provider).apiKey) continue;
    try {
      return await invoke(provider, messages);
    } catch (error: unknown) {
      failures.push(provider);
      const status =
        typeof error === "object" && error && "status" in error
          ? String((error as { status?: unknown }).status ?? "unknown")
          : "unknown";
      logger.warn(`${provider} NPC reply failed (status=${status}); trying fallback`);
    }
  }
  throw new Error(
    failures.length > 0
      ? `NPC providers unavailable: ${failures.join(",")}`
      : "No NPC LLM provider is configured",
  );
}
