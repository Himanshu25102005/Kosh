import { eq } from "drizzle-orm";
import { db } from "@/database/client";
import { planningProfile, plannedAllocations, transactions, type PlanningProfile, type PlannedAllocation } from "@/database/schema";
import { parseRupeesToPaise } from "@/domain/money";
import { allocationAmountPaise, allocationPlan, type AllocationBasis } from "@/domain/allocations";
import { seedDefaults } from "@/repositories/financeRepository";

const now = () => new Date().toISOString(); const id = () => `allocation_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
export type AllocationSummary = PlannedAllocation & { amountPaise: number };
export type PlanningSummary = { profile: PlanningProfile; allocations: AllocationSummary[]; plan: ReturnType<typeof allocationPlan> };
export type MonthlyAllocationSummary = AllocationSummary & { completedPaise: number; remainingPaise: number; complete: boolean };

export async function getMonthlyAllocationSummary(month: string): Promise<MonthlyAllocationSummary[]> {
  const summary = await getPlanningSummary();
  const rows = transactions ? db.select().from(transactions).all() : [];
  return summary.allocations.map((allocation) => {
    const completedPaise = rows.filter((item) => item.allocationId === allocation.id && item.date.slice(0, 7) === month && item.direction === "out").reduce((total, item) => total + item.amountPaise, 0);
    return { ...allocation, completedPaise, remainingPaise: Math.max(0, allocation.amountPaise - completedPaise), complete: completedPaise >= allocation.amountPaise };
  });
}

export async function getPlanningSummary(): Promise<PlanningSummary> {
  await seedDefaults();
  const profile = db.select().from(planningProfile).where(eq(planningProfile.id, "profile_default")).limit(1).all()[0];
  const safeProfile = profile ?? { id: "profile_default", name: "Saish", avatarUri: null, fixedSalaryPaise: 0, updatedAt: now() };
  const rows = db.select().from(plannedAllocations).where(eq(plannedAllocations.archived, 0)).all();
  const allocations = rows.map((item) => ({ ...item, amountPaise: allocationAmountPaise({ basis: item.basis as AllocationBasis, percentageBps: item.percentageBps, fixedAmountPaise: item.fixedAmountPaise }, safeProfile.fixedSalaryPaise) }));
  return { profile: safeProfile, allocations, plan: allocationPlan(safeProfile.fixedSalaryPaise, allocations.map((item) => item.amountPaise)) };
}

export async function updatePlanningProfile(input: { name: string; fixedSalaryPaise: number; avatarUri?: string | null }): Promise<void> {
  await seedDefaults(); const name = input.name.trim() || "Saish"; if (!Number.isInteger(input.fixedSalaryPaise) || input.fixedSalaryPaise < 0) throw new Error("Salary must be zero or a positive amount.");
  const avatarUri = input.avatarUri === undefined ? undefined : input.avatarUri;
  db.insert(planningProfile).values({ id: "profile_default", name, avatarUri: avatarUri ?? null, fixedSalaryPaise: input.fixedSalaryPaise, updatedAt: now() }).onConflictDoUpdate({ target: planningProfile.id, set: { name, ...(avatarUri === undefined ? {} : { avatarUri }), fixedSalaryPaise: input.fixedSalaryPaise, updatedAt: now() } }).run();
}

export type AllocationInput = { name: string; basis: AllocationBasis; value: string; goalId?: string | null; notes?: string };
function values(input: AllocationInput) { const name = input.name.trim(); if (!name) throw new Error("Allocation name is required."); if (input.basis === "percentage") { const percentage = Number(input.value); if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) throw new Error("Percentage must be between 0 and 100."); return { name, basis: input.basis, percentageBps: Math.round(percentage * 100), fixedAmountPaise: null, goalId: input.goalId ?? null, notes: input.notes?.trim() || null }; } const fixedAmountPaise = parseRupeesToPaise(input.value); if (fixedAmountPaise <= 0) throw new Error("Fixed allocation must be positive."); return { name, basis: input.basis, percentageBps: null, fixedAmountPaise, goalId: input.goalId ?? null, notes: input.notes?.trim() || null }; }
export async function createAllocation(input: AllocationInput): Promise<void> { await seedDefaults(); db.insert(plannedAllocations).values({ id: id(), ...values(input), archived: 0, createdAt: now() }).run(); }
export async function updateAllocation(allocationId: string, input: AllocationInput): Promise<void> { await seedDefaults(); db.update(plannedAllocations).set(values(input)).where(eq(plannedAllocations.id, allocationId)).run(); }
export async function deleteAllocation(allocationId: string): Promise<void> { await seedDefaults(); db.update(plannedAllocations).set({ archived: 1 }).where(eq(plannedAllocations.id, allocationId)).run(); }
