import { allocationAmountPaise, allocationPlan } from "@/domain/allocations";

describe("planned allocations", () => {
  test("calculates percentage and fixed allocations", () => {
    expect(allocationAmountPaise({ basis: "percentage", percentageBps: 1000 }, 5000000)).toBe(500000);
    expect(allocationAmountPaise({ basis: "fixed", fixedAmountPaise: 200000 }, 5000000)).toBe(200000);
  });
  test("reports over-allocation deficit", () => {
    expect(allocationPlan(5000000, [3000000, 2500000])).toMatchObject({ totalPaise: 5500000, deficitPaise: 500000, overAllocated: true });
  });
});
