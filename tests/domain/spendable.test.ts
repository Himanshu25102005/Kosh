import { calculateSpendableTotal } from "@/domain/spendable";

describe("calculateSpendableTotal", () => {
  it("includes only spending-tagged accounts", () => {
    expect(calculateSpendableTotal([
      { id: "spending", isSpending: 1, openingBalancePaise: 10000 },
      { id: "savings", isSpending: 0, openingBalancePaise: 50000 }
    ], [
      { accountId: "spending", amountPaise: 2500, direction: "out" },
      { accountId: "savings", amountPaise: 10000, direction: "in" }
    ])).toBe(7500);
  });
  it("subtracts active goal reservations without changing the account balance", () => {
    expect(calculateSpendableTotal([
      { id: "spending", isSpending: 1, openingBalancePaise: 10000, reservedGoalPaise: 3000 }
    ], [])).toBe(7000);
  });
});
