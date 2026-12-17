import { calculateAccountBalance, calculateNetWorth } from "@/domain/transactions";

describe("transaction correctness", () => {
  it("calculates account balance with income and expense", () => {
    expect(calculateAccountBalance(0, [{ amountPaise: 10000, direction: "in" }, { amountPaise: 2500, direction: "out" }])).toBe(7500);
  });
  it("does not count transfers in net worth", () => {
    expect(calculateNetWorth([{ openingBalancePaise: 0 }], [{ amountPaise: 10000, direction: "out", type: "transfer" }, { amountPaise: 10000, direction: "in", type: "transfer" }])).toBe(0);
  });
  it("does not deduct virtual goal contributions from an account", () => {
    expect(calculateAccountBalance(10000, [{ amountPaise: 3000, direction: "out", type: "goal_contribution" }])).toBe(10000);
  });
});
