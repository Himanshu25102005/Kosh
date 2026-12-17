import { calculateSavingsTotal } from "@/domain/savings";

describe("savings totals", () => {
  it("includes savings account balances and goal savings", () => {
    expect(calculateSavingsTotal([{ id: "fund", isSavings: 1, openingBalancePaise: 100000 }, { id: "cash", isSavings: 0, openingBalancePaise: 50000 }], [{ accountId: "fund", amountPaise: 25000, direction: "in" }, { accountId: "cash", amountPaise: 99999, direction: "in" }], 40000)).toBe(165000);
  });

  it("reduces savings when money is transferred out", () => {
    expect(calculateSavingsTotal([{ id: "fund", isSavings: 1, openingBalancePaise: 100000 }], [{ accountId: "fund", amountPaise: 25000, direction: "out" }], 0)).toBe(75000);
  });
});
