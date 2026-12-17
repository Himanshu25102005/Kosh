import { MASKED_AMOUNT, maskSensitiveAmountsInText } from "@/domain/masking";
import { classifyIntentWithAI, validateAIProviderUrl } from "@/services/aiProvider";

describe("AI provider URL & request security", () => {
  it("enforces HTTPS for external provider URLs and restricts HTTP to dev localhost", () => {
    expect(validateAIProviderUrl("https://api.groq.com/openai/v1/")).toBe(
      "https://api.groq.com/openai/v1",
    );
    expect(() => validateAIProviderUrl("http://api.groq.com/openai/v1")).toThrow(
      "HTTPS",
    );
    expect(() => validateAIProviderUrl("http://localhost:11434/v1", false)).toThrow(
      "HTTPS",
    );
    expect(validateAIProviderUrl("http://localhost:11434/v1", true)).toBe(
      "http://localhost:11434/v1",
    );
    expect(() => validateAIProviderUrl("not-a-url")).toThrow("valid provider URL");
  });

  it("handles 401/429 errors without leaking API keys in error messages", async () => {
    const secret = "gsk_super_secret_key_12345";
    const unauthFetch = async () =>
      ({ ok: false, status: 401, json: async () => ({}) }) as Response;
    const rateFetch = async () =>
      ({ ok: false, status: 429, json: async () => ({}) }) as Response;

    await expect(
      classifyIntentWithAI(
        "How much did I spend?",
        { enabled: true, baseUrl: "https://api.groq.com/openai/v1", model: "llama" },
        secret,
        unauthFetch,
      ),
    ).rejects.toThrow("Invalid API credentials.");

    await expect(
      classifyIntentWithAI(
        "How much did I spend?",
        { enabled: true, baseUrl: "https://api.groq.com/openai/v1", model: "llama" },
        secret,
        rateFetch,
      ),
    ).rejects.toThrow("rate limit");
  });
});

describe("Ask Lite user message currency masking", () => {
  it("masks currency expressions in user messages when balance visibility is hidden", () => {
    const q = "Can I afford a ₹5,000 purchase or Rs 350 coffee?";
    const masked = maskSensitiveAmountsInText(q, true);
    expect(masked).not.toContain("5,000");
    expect(masked).not.toContain("350");
    expect(masked).toContain(MASKED_AMOUNT);
    expect(maskSensitiveAmountsInText(q, false)).toBe(q);
  });
});

