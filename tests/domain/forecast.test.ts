import type {
  ExpectedIncome,
  RecurringOccurrence,
  RecurringPayment,
  Transaction,
} from "@/database/schema";
import { buildCashFlowForecast } from "@/domain/forecast";
import type { AccountBalance } from "@/repositories/accountsRepository";

const spendAcc: AccountBalance = {
  id: "acc_spend",
  name: "HDFC Spend",
  type: "bank",
  isSavings: 0,
  isSpending: 1,
  systemAccount: 0,
  sortOrder: 0,
  openingBalancePaise: 0,
  archived: 0,
  createdAt: "2026-01-01",
  balancePaise: 100000,
  reservedGoalPaise: 0,
  availableBalancePaise: 100000,
};

const savingsAcc: AccountBalance = {
  ...spendAcc,
  id: "acc_save",
  name: "Savings",
  isSavings: 1,
  isSpending: 0,
  balancePaise: 500000,
  availableBalancePaise: 500000,
};

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "tx-1",
    type: "expense",
    direction: "out",
    amountPaise: 10000,
    accountId: "acc_spend",
    categoryId: "cat_1",
    relatedAccountId: null,
    goalId: null,
    allocationId: null,
    transferGroupId: null,
    date: "2026-02-20",
    occurredAt: "2026-02-20T12:00:00.000",
    merchant: null,
    note: null,
    createdAt: "2026-02-20T12:00:00.000",
    ...overrides,
  };
}

describe("deterministic cash flow forecasting", () => {
  it("computes scheduled-only projection with expected income and shortfall detection", () => {
    const recurring: RecurringPayment[] = [
      {
        id: "rec_rent",
        name: "Rent",
        kind: "rent",
        amountPaise: 150000,
        frequency: "monthly",
        billingDay: 5,
        nextDueDate: "2026-03-05",
        startDate: null,
        endDate: null,
        accountId: "acc_spend",
        categoryId: null,
        notes: null,
        reminderDaysBefore: 1,
        status: "active",
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ];

    const incomes: ExpectedIncome[] = [
      {
        id: "inc_sal",
        name: "Salary",
        amountPaise: 200000,
        frequency: "monthly",
        billingDay: 10,
        nextDueDate: "2026-03-10",
        endDate: null,
        accountId: "acc_spend",
        status: "active",
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ];

    const result = buildCashFlowForecast({
      today: "2026-03-01",
      horizonDays: 30,
      mode: "scheduled",
      scope: { kind: "spendable" },
      accounts: [spendAcc, savingsAcc],
      transactions: [],
      recurringPayments: recurring,
      recurringOccurrences: [],
      expectedIncomes: incomes,
    });

    // Starts at 100000 (spendable only, excludes savingsAcc 500000)
    expect(result.startingBalancePaise).toBe(100000);
    // Mar 5 Rent (-150000) -> -50000 shortfall!
    expect(result.shortfallDate).toBe("2026-03-05");
    expect(result.shortfallAmountPaise).toBe(50000);
    expect(result.shortfallDrivers).toEqual(["Rent"]);
    // Mar 10 Salary (+200000) -> +150000 end balance
    expect(result.projectedEndBalancePaise).toBe(150000);
  });

  it("prevents double-counting recurring expenses and excludes transfers/adjustments in historical estimates", () => {
    const recurring: RecurringPayment[] = [
      {
        id: "rec_sub",
        name: "Netflix",
        kind: "subscription",
        amountPaise: 60000,
        frequency: "monthly",
        billingDay: 15,
        nextDueDate: "2026-03-15",
        startDate: null,
        endDate: null,
        accountId: "acc_spend",
        categoryId: null,
        notes: null,
        reminderDaysBefore: 1,
        status: "active",
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ];

    const occs: RecurringOccurrence[] = [
      {
        id: "rocc-1",
        recurringId: "rec_sub",
        dueDate: "2026-02-15",
        status: "paid",
        amountPaise: 60000,
        transactionId: "tx_rec_linked",
        resolvedAt: "2026-02-15T12:00:00.000",
        createdAt: "2026-02-15T12:00:00.000",
      },
    ];

    const txs: Transaction[] = [
      makeTx({ id: "tx_rec_linked", amountPaise: 60000, date: "2026-02-15" }),
      makeTx({ id: "tx_tr", type: "transfer", amountPaise: 900000, date: "2026-02-16" }),
      makeTx({ id: "tx_adj", type: "balance_adjustment", amountPaise: 500000, date: "2026-02-17" }),
      makeTx({ id: "tx_1", amountPaise: 10000, date: "2026-02-18" }),
      makeTx({ id: "tx_2", amountPaise: 10000, date: "2026-02-19" }),
      makeTx({ id: "tx_3", amountPaise: 10000, date: "2026-02-20" }),
    ];

    const result = buildCashFlowForecast({
      today: "2026-03-01",
      horizonDays: 30,
      mode: "estimated",
      scope: { kind: "spendable" },
      accounts: [spendAcc],
      transactions: txs,
      recurringPayments: recurring,
      recurringOccurrences: occs,
      expectedIncomes: [],
      lookbackDays: 30,
    });

    // Only tx_1 + tx_2 + tx_3 = 30000 paise over 30 days = 1000 paise/day
    expect(result.hasSufficientHistory).toBe(true);
    expect(result.dailyEstimatedSpendPaise).toBe(1000);
    expect(result.totalEstimatedAdditionalSpendingPaise).toBe(30000);
  });

  it("handles insufficient history gracefully without fabricating estimates", () => {
    const result = buildCashFlowForecast({
      today: "2026-03-01",
      horizonDays: 7,
      mode: "estimated",
      scope: { kind: "spendable" },
      accounts: [spendAcc],
      transactions: [makeTx({ id: "tx_only_one", date: "2026-02-25" })],
      recurringPayments: [],
      recurringOccurrences: [],
      expectedIncomes: [],
    });

    expect(result.hasSufficientHistory).toBe(false);
    expect(result.dailyEstimatedSpendPaise).toBe(0);
    expect(result.projectedEndBalancePaise).toBe(100000);
  });
});

