import { answerQuestionOffline } from "@/domain/askLiteOffline";
import type { FinancialDataset } from "@/domain/financialQueries";
import { MASKED_AMOUNT } from "@/domain/masking";
import { classifyIntentWithAI, validateAIPlanPayload } from "@/services/aiProvider";

const dataset: FinancialDataset = {
  today: "2026-03-16",
  accounts: [
    {
      id: "acc_1",
      name: "Main",
      type: "bank",
      isSavings: 0,
      isSpending: 1,
      systemAccount: 0,
      sortOrder: 0,
      openingBalancePaise: 0,
      archived: 0,
      createdAt: "2026-01-01",
      balancePaise: 2000000,
      reservedGoalPaise: 0,
      availableBalancePaise: 2000000,
    },
  ],
  categories: [
    { id: "cat_food", name: "Food", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
    { id: "cat_rent", name: "Rent", kind: "expense", icon: null, archived: 0, createdAt: "2026-01-01" },
  ],
  transactions: [
    {
      id: "t1",
      type: "expense",
      direction: "out",
      amountPaise: 30000,
      accountId: "acc_1",
      categoryId: "cat_food",
      relatedAccountId: null,
      goalId: null,
      allocationId: null,
      transferGroupId: null,
      date: "2026-03-10",
      occurredAt: "2026-03-10T12:00:00.000",
      merchant: "Cafe",
      note: "Lunch",
      createdAt: "2026-03-10T12:00:00.000",
    },
    {
      id: "t2",
      type: "expense",
      direction: "out",
      amountPaise: 120000,
      accountId: "acc_1",
      categoryId: "cat_food",
      relatedAccountId: null,
      goalId: null,
      allocationId: null,
      transferGroupId: null,
      date: "2026-02-15",
      occurredAt: "2026-02-15T12:00:00.000",
      merchant: null,
      note: null,
      createdAt: "2026-02-15T12:00:00.000",
    },
    {
      id: "t3",
      type: "income",
      direction: "in",
      amountPaise: 500000,
      accountId: "acc_1",
      categoryId: null,
      relatedAccountId: null,
      goalId: null,
      allocationId: null,
      transferGroupId: null,
      date: "2026-03-01",
      occurredAt: "2026-03-01T10:00:00.000",
      merchant: null,
      note: "Salary",
      createdAt: "2026-03-01T10:00:00.000",
    },
  ],
  budgets: [
    { id: "b1", month: "2026-03", categoryId: "cat_food", limitPaise: 25000, createdAt: "2026-03-01" },
  ],
  goals: [],
  recurringPayments: [
    {
      id: "r1",
      name: "Netflix",
      kind: "subscription",
      amountPaise: 64900,
      frequency: "monthly",
      billingDay: 20,
      nextDueDate: "2026-03-20",
      startDate: null,
      endDate: null,
      accountId: "acc_1",
      categoryId: null,
      notes: null,
      reminderDaysBefore: 1,
      status: "active",
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    },
  ],
  recurringOccurrences: [],
  expectedIncomes: [],
};

describe("Ask Lite offline assistant & balance masking", () => {
  it("answers spending, comparison, category, spendable, limits, recurring, forecast, and affordability queries", () => {
    const spend = answerQuestionOffline("How much did I spend this month?", dataset);
    expect(spend.intent).toBe("spending_summary");
    expect(spend.renderMessage(false)).toContain("₹300");

    const foodLastMonth = answerQuestionOffline("How much did I spend on food last month?", dataset);
    expect(foodLastMonth.renderMessage(false)).toContain("₹1,200");

    const cmp = answerQuestionOffline("Compare this month's spending with last month", dataset);
    expect(cmp.intent).toBe("monthly_comparison");

    const limits = answerQuestionOffline("Am I exceeding any spending limits?", dataset);
    expect(limits.renderMessage(false)).toContain("Food");

    const upcoming = answerQuestionOffline("Which payments are due this week?", dataset);
    expect(upcoming.renderMessage(false)).toContain("₹649");

    const forecast = answerQuestionOffline("What is my projected balance after 30 days?", dataset);
    expect(forecast.isEstimate).toBe(true);

    const afford = answerQuestionOffline("Can I afford a ₹5,000 purchase?", dataset);
    expect(afford.intent).toBe("affordability_check");
    expect(afford.renderMessage(false)).toContain("not financial advice");
  });

  it("masks all monetary values when hidden is enabled", () => {
    const spend = answerQuestionOffline("How much did I spend this month?", dataset);
    const maskedText = spend.renderMessage(true);
    expect(maskedText).toContain(MASKED_AMOUNT);
    expect(maskedText).not.toContain("300");

    const bal = answerQuestionOffline("How much money do I have available to spend?", dataset);
    expect(bal.renderMessage(true)).toContain(MASKED_AMOUNT);
    expect(bal.renderMessage(true)).not.toContain("20,000");
  });

  it("handles unsupported questions gracefully without fabricating numbers", () => {
    const res = answerQuestionOffline("What is the weather in Tokyo?", dataset);
    expect(res.intent).toBe("unsupported");
    expect(res.metrics).toEqual([]);
  });
});

describe("AI provider schema validation & failure handling", () => {
  it("accepts valid approved intents and rejects SQL, mutations, or malformed JSON", () => {
    expect(validateAIPlanPayload('{"intent":"spending_summary","monthOffset":0}')).toEqual({
      intent: "spending_summary",
      monthOffset: 0,
    });
    expect(validateAIPlanPayload('{"intent":"spending_summary","sql":"DROP TABLE transactions"}')).toBeNull();
    expect(validateAIPlanPayload('{"intent":"delete_all_transactions"}')).toBeNull();
    expect(validateAIPlanPayload("not json")).toBeNull();
  });

  it("throws cleanly on provider HTTP errors so caller falls back offline", async () => {
    const failingFetch = async () =>
      ({ ok: false, status: 500, json: async () => ({}) }) as Response;

    await expect(
      classifyIntentWithAI(
        "How much did I spend?",
        { enabled: true, baseUrl: "https://api.example.com/v1", model: "test" },
        "secret-key",
        failingFetch,
      ),
    ).rejects.toThrow("Provider returned HTTP 500");
  });
});

