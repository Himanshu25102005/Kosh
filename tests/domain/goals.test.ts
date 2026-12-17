import { calculateGoalMetrics, monthsRemainingUntil } from "@/domain/goals";

describe("goal calculations", () => {
  test("calculates remaining months and required monthly contribution", () => {
    expect(monthsRemainingUntil("2026-08-18", "2026-12-31")).toBe(5);
    expect(calculateGoalMetrics(100000, [25000, 10000], "2026-12-31", "2026-08-18")).toMatchObject({ contributedPaise: 35000, remainingPaise: 65000, progressRatio: 0.35, requiredMonthlyPaise: 13000, isOverdue: false });
  });

  test("marks completed and overdue goals deterministically", () => {
    expect(calculateGoalMetrics(100000, [100000], "2026-07-01", "2026-08-18")).toMatchObject({ progressRatio: 1, remainingPaise: 0, effectiveStatus: "completed", isOverdue: false });
    expect(calculateGoalMetrics(100000, [20000], "2026-07-01", "2026-08-18")).toMatchObject({ remainingPaise: 80000, monthsRemaining: 0, requiredMonthlyPaise: 0, effectiveStatus: "active", isOverdue: true });
  });

  test("supports open-ended goals without a deadline", () => {
    expect(monthsRemainingUntil("2026-08-18", undefined)).toBe(0);
    expect(calculateGoalMetrics(100000, [25000], undefined, "2026-08-18")).toMatchObject({ remainingPaise: 75000, monthsRemaining: 0, requiredMonthlyPaise: 0, isOverdue: false, effectiveStatus: "active" });
  });

  test("supports an optional fixed monthly pace", () => {
    expect(calculateGoalMetrics(100000, [25000], undefined, "2026-08-18", 15000)).toMatchObject({ requiredMonthlyPaise: 15000, isOverdue: false });
  });
});
