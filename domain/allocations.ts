export type AllocationBasis = "percentage" | "fixed";

export function allocationAmountPaise(input: { basis: AllocationBasis; percentageBps?: number | null; fixedAmountPaise?: number | null }, salaryPaise: number): number {
  if (input.basis === "percentage") return Math.round(salaryPaise * (input.percentageBps ?? 0) / 10_000);
  return input.fixedAmountPaise ?? 0;
}

export function allocationPlan(salaryPaise: number, amountsPaise: number[]): { totalPaise: number; remainingPaise: number; deficitPaise: number; overAllocated: boolean } {
  const totalPaise = amountsPaise.reduce((sum, amount) => sum + amount, 0);
  const remainingPaise = Math.max(0, salaryPaise - totalPaise);
  const deficitPaise = Math.max(0, totalPaise - salaryPaise);
  return { totalPaise, remainingPaise, deficitPaise, overAllocated: deficitPaise > 0 };
}
