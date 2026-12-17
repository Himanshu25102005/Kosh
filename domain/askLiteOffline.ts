import {
  queryAffordability,
  queryCashFlowForecast,
  queryLargestExpenses,
  queryMonthlyComparison,
  queryMonthlySavings,
  queryRecurringCommitments,
  querySavingsGoals,
  querySpendableAndBalances,
  querySpendingLimits,
  querySpendingSummary,
  queryTopCategories,
  queryUpcomingPayments,
  type AssistantQueryResult,
  type FinancialDataset,
} from "@/domain/financialQueries";
import { parseIndianAmountToPaise } from "@/domain/nlTransactionParser";

export const APPROVED_INTENTS = [
  "spending_summary",
  "monthly_comparison",
  "top_categories",
  "largest_expenses",
  "spendable_balance",
  "monthly_savings",
  "recurring_commitments",
  "upcoming_payments",
  "spending_limits",
  "savings_goals",
  "cash_flow_forecast",
  "affordability_check",
  "unsupported",
] as const;

export type ApprovedIntentName = (typeof APPROVED_INTENTS)[number];

export type RecognizedIntent = {
  intent: ApprovedIntentName;
  monthOffset?: 0 | -1;
  categoryQuery?: string;
  horizonDays?: 7 | 30 | 90;
  purchasePaise?: number;
};

export const SUGGESTED_QUESTIONS = [
  "How much did I spend this month?",
  "Compare this month's spending with last month",
  "Which category costs me the most?",
  "How much money do I have available to spend?",
  "Which payments are due this week?",
  "What is my projected balance after 30 days?",
];

export function recognizeOfflineIntent(question: string, data: FinancialDataset): RecognizedIntent {
  const lower = question.trim().toLowerCase();
  if (!lower) return { intent: "unsupported" };

  const monthOffset: 0 | -1 = /\blast month\b|\bprevious month\b/.test(lower) ? -1 : 0;

  if (/\bafford\b|\bcan i buy\b|\bcan i spend\b/.test(lower)) {
    const { paise } = parseIndianAmountToPaise(question);
    if (paise && paise > 0) {
      return { intent: "affordability_check", purchasePaise: paise };
    }
  }

  if (/\bcompare\b|\bvs\b|\blast month\b.*\bthis month\b|\bthis month\b.*\blast month\b/.test(lower)) {
    return { intent: "monthly_comparison" };
  }

  if (/\bprojected\b|\bforecast\b|\bafter\s+\d+\s+days\b|\bnext\s+\d+\s+days\b/.test(lower)) {
    const horizonDays: 7 | 30 | 90 = /\b7\s*days\b|\bweek\b/.test(lower)
      ? 7
      : /\b90\s*days\b|\b3\s*months\b/.test(lower)
        ? 90
        : 30;
    return { intent: "cash_flow_forecast", horizonDays };
  }

  if (/\bwhich payments\b|\bdue\b|\bupcoming\b/.test(lower)) {
    return { intent: "upcoming_payments", horizonDays: /\bmonth\b/.test(lower) ? 30 : 7 };
  }

  if (/\bsubscription|\brecurring\b|\bbills\b/.test(lower)) {
    return { intent: "recurring_commitments" };
  }

  if (/\blimit|\bbudget|\bexceeding\b|\boverspend/.test(lower)) {
    return { intent: "spending_limits" };
  }

  if (/\bgoal|\bgoals\b/.test(lower)) {
    return { intent: "savings_goals" };
  }

  if (/\bavailable to spend\b|\bspendable\b|\bnet worth\b|\bbalance\b/.test(lower)) {
    return { intent: "spendable_balance" };
  }

  if (/\bsaving\b|\bsaved every month\b|\bsavings rate\b/.test(lower)) {
    return { intent: "monthly_savings" };
  }

  if (/\blargest\b|\bbiggest\b|\bhighest expense/.test(lower)) {
    return { intent: "largest_expenses", monthOffset };
  }

  if (/\bwhich category\b|\bmost\b|\btop categor/.test(lower)) {
    return { intent: "top_categories", monthOffset };
  }

  if (/\bspend\b|\bspent\b|\bexpense/.test(lower)) {
    const matchedCat = data.categories.find(
      (c) => c.kind === "expense" && lower.includes(c.name.toLowerCase()),
    );
    return {
      intent: "spending_summary",
      monthOffset,
      categoryQuery: matchedCat?.name,
    };
  }

  return { intent: "unsupported" };
}

export function executeApprovedQuery(
  recognized: RecognizedIntent,
  data: FinancialDataset,
): AssistantQueryResult {
  switch (recognized.intent) {
    case "spending_summary":
      return querySpendingSummary(data, recognized.monthOffset ?? 0, recognized.categoryQuery);
    case "monthly_comparison":
      return queryMonthlyComparison(data);
    case "top_categories":
      return queryTopCategories(data, recognized.monthOffset ?? 0);
    case "largest_expenses":
      return queryLargestExpenses(data, recognized.monthOffset ?? 0);
    case "spendable_balance":
      return querySpendableAndBalances(data);
    case "monthly_savings":
      return queryMonthlySavings(data);
    case "recurring_commitments":
      return queryRecurringCommitments(data);
    case "upcoming_payments":
      return queryUpcomingPayments(data, recognized.horizonDays ?? 7);
    case "spending_limits":
      return querySpendingLimits(data);
    case "savings_goals":
      return querySavingsGoals(data);
    case "cash_flow_forecast":
      return queryCashFlowForecast(data, recognized.horizonDays ?? 30);
    case "affordability_check":
      return queryAffordability(data, recognized.purchasePaise ?? 0);
    case "unsupported":
    default:
      return {
        intent: "unsupported",
        scopeLabel: "Offline assistant",
        isEstimate: false,
        metrics: [],
        renderMessage: () =>
          "I can't answer that question yet. Try asking about your monthly spending, top categories, spendable balance, spending limits, goals, recurring bills, or 30-day forecast.",
      };
  }
}

export function answerQuestionOffline(
  question: string,
  data: FinancialDataset,
): AssistantQueryResult {
  const recognized = recognizeOfflineIntent(question, data);
  return executeApprovedQuery(recognized, data);
}

