import {
  APPROVED_INTENTS,
  type ApprovedIntentName,
  type RecognizedIntent,
} from "@/domain/askLiteOffline";

export const AI_CONFIG_KEY = "lite_ai_config_v1";
export const AI_API_KEY_STORAGE = "lite_ai_api_key_v1";
export const AI_REQUEST_TIMEOUT_MS = 12000;

export type AIProviderConfig = {
  enabled: boolean;
  baseUrl: string;
  model: string;
};

export const DEFAULT_AI_CONFIG: AIProviderConfig = {
  enabled: false,
  baseUrl: "https://api.groq.com/openai/v1",
  model: "llama-3.1-8b-instant",
};

const memorySecrets = new Map<string, string>();
const memoryConfig = new Map<string, string>();

async function getKvStore() {
  try {
    if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
      return {
        getItem: async (k: string) => window.localStorage.getItem(k),
        setItem: async (k: string, v: string) => window.localStorage.setItem(k, v),
      };
    }
    const mod = await import("expo-sqlite/kv-store");
    if (mod.default && typeof mod.default.getItem === "function") return mod.default;
  } catch {
    // Fallback below
  }
  return {
    getItem: async (k: string) => memoryConfig.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      memoryConfig.set(k, v);
    },
  };
}

/**
 * Validates that an external AI provider URL uses HTTPS.
 * Localhost HTTP endpoints are permitted only in development mode.
 */
export function validateAIProviderUrl(rawUrl: string, allowDevLocalhost = false): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid provider URL.");
  }

  if (parsed.protocol === "https:") {
    return trimmed;
  }

  const isLocalHost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "10.0.2.2";

  if (allowDevLocalhost && parsed.protocol === "http:" && isLocalHost) {
    return trimmed;
  }

  throw new Error("External AI provider URL must use HTTPS.");
}

export async function getAIConfig(): Promise<AIProviderConfig> {
  try {
    const store = await getKvStore();
    const raw = await store.getItem(AI_CONFIG_KEY);
    if (!raw) return DEFAULT_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AIProviderConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : DEFAULT_AI_CONFIG.baseUrl,
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_AI_CONFIG.model,
    };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export async function setAIConfig(config: AIProviderConfig): Promise<void> {
  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  const validUrl = validateAIProviderUrl(config.baseUrl, isDev);
  const store = await getKvStore();
  await store.setItem(
    AI_CONFIG_KEY,
    JSON.stringify({
      enabled: Boolean(config.enabled),
      baseUrl: validUrl,
      model: config.model.trim() || DEFAULT_AI_CONFIG.model,
    }),
  );
}

export async function getAIApiKey(): Promise<string | null> {
  try {
    const SecureStore = await import("expo-secure-store");
    if (typeof SecureStore.getItemAsync === "function") {
      return await SecureStore.getItemAsync(AI_API_KEY_STORAGE);
    }
  } catch {
    // Fallback for web/tests
  }
  return memorySecrets.get(AI_API_KEY_STORAGE) ?? null;
}

export async function setAIApiKey(apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  try {
    const SecureStore = await import("expo-secure-store");
    if (typeof SecureStore.setItemAsync === "function") {
      if (trimmed) {
        await SecureStore.setItemAsync(AI_API_KEY_STORAGE, trimmed);
      } else if (typeof SecureStore.deleteItemAsync === "function") {
        await SecureStore.deleteItemAsync(AI_API_KEY_STORAGE);
      }
      return;
    }
  } catch {
    // Fallback for web/tests
  }
  if (trimmed) memorySecrets.set(AI_API_KEY_STORAGE, trimmed);
  else memorySecrets.delete(AI_API_KEY_STORAGE);
}

export async function clearAIApiKey(): Promise<void> {
  await setAIApiKey("");
}

/**
 * Strictly validates untrusted LLM JSON output against the approved read-only intents.
 * Rejects arbitrary SQL, unknown tools, or malformed fields.
 */
export function validateAIPlanPayload(rawJson: string): RecognizedIntent | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    if (typeof parsed.sql === "string" || typeof parsed.mutation === "string") {
      return null;
    }

    const intent = parsed.intent;
    if (
      typeof intent !== "string" ||
      !(APPROVED_INTENTS as readonly string[]).includes(intent)
    ) {
      return null;
    }

    const result: RecognizedIntent = {
      intent: intent as ApprovedIntentName,
    };

    if (parsed.monthOffset === 0 || parsed.monthOffset === -1) {
      result.monthOffset = parsed.monthOffset;
    }
    if (typeof parsed.categoryQuery === "string" && parsed.categoryQuery.trim().length <= 40) {
      result.categoryQuery = parsed.categoryQuery.trim();
    }
    if (parsed.horizonDays === 7 || parsed.horizonDays === 30 || parsed.horizonDays === 90) {
      result.horizonDays = parsed.horizonDays;
    }
    if (
      typeof parsed.purchasePaise === "number" &&
      Number.isInteger(parsed.purchasePaise) &&
      parsed.purchasePaise > 0
    ) {
      result.purchasePaise = parsed.purchasePaise;
    }

    return result;
  } catch {
    return null;
  }
}

export async function classifyIntentWithAI(
  question: string,
  config: AIProviderConfig,
  apiKey: string,
  fetcher: typeof fetch = fetch,
  externalSignal?: AbortSignal,
): Promise<RecognizedIntent | null> {
  if (!config.enabled || !apiKey.trim()) return null;

  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  const safeBaseUrl = validateAIProviderUrl(config.baseUrl, isDev);
  const endpoint = `${safeBaseUrl}/chat/completions`;

  const systemPrompt = [
    "You are a strict intent classifier for a personal finance app.",
    `Return ONLY valid JSON with key "intent" chosen from: ${APPROVED_INTENTS.join(", ")}.`,
    'Optional keys: "monthOffset" (0 or -1), "categoryQuery" (string), "horizonDays" (7, 30, or 90), "purchasePaise" (positive integer).',
    "Never include SQL or write operations.",
  ].join(" ");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort);

  try {
    const res = await fetcher(endpoint, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: 120,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: question.slice(0, 300) },
        ],
      }),
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error("Invalid API credentials.");
    }
    if (res.status === 429) {
      throw new Error("Provider rate limit reached. Try again shortly.");
    }
    if (!res.ok) {
      throw new Error(`Provider returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;

    return validateAIPlanPayload(content);
  } catch (reason) {
    if (reason instanceof Error && reason.name === "AbortError") {
      throw new Error("AI request timed out.");
    }
    throw reason instanceof Error ? reason : new Error("AI request failed.");
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export async function testAIConnection(
  config: AIProviderConfig,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) {
    return { ok: false, message: "Enter an API key first." };
  }
  try {
    const intent = await classifyIntentWithAI(
      "How much did I spend this month?",
      { ...config, enabled: true },
      apiKey,
      fetcher,
    );
    if (!intent) {
      return { ok: false, message: "Provider responded, but output did not match schema." };
    }
    return { ok: true, message: `Connected (${config.model}).` };
  } catch (reason) {
    return {
      ok: false,
      message: reason instanceof Error ? reason.message : "Connection failed.",
    };
  }
}
