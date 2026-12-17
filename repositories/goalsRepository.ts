import { desc, eq } from "drizzle-orm";
import { db, initializeDatabase, sqlite } from "@/database/client";
import { accounts, goalContributions, goals, transactions, type Goal, type GoalContribution } from "@/database/schema";
import { todayLocalDateKey, validateDateKey, validateLocalDateTime } from "@/domain/dates";
import { calculateGoalMetrics, type GoalMetrics } from "@/domain/goals";
import { parseRupeesToPaise } from "@/domain/money";
import { seedDefaults } from "@/repositories/financeRepository";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export type GoalSummary = Goal & { contributions: GoalContribution[]; metrics: GoalMetrics };

function toSummary(goal: Goal, contributions: GoalContribution[], today = todayLocalDateKey()): GoalSummary {
  const calculated = calculateGoalMetrics(goal.targetAmountPaise, contributions.map((item) => item.amountPaise), goal.deadline, today, goal.monthlyPacePaise);
  return { ...goal, contributions, metrics: { ...calculated, effectiveStatus: goal.status as "active" | "completed" | "archived" } };
}

export async function listGoalSummaries(includeCompleted = false): Promise<GoalSummary[]> {
  await seedDefaults();
  const goalList = db.select().from(goals).orderBy(desc(goals.priority), desc(goals.deadline)).all().filter((goal) => includeCompleted ? goal.status !== "archived" : goal.status === "active");
  return goalList.map((goal) => toSummary(goal, db.select().from(goalContributions).where(eq(goalContributions.goalId, goal.id)).orderBy(desc(goalContributions.occurredAt)).all()));
}

export async function getGoalSummary(goalId: string): Promise<GoalSummary | undefined> {
  await seedDefaults();
  const goal = db.select().from(goals).where(eq(goals.id, goalId)).limit(1).all()[0];
  if (!goal) return undefined;
  return toSummary(goal, db.select().from(goalContributions).where(eq(goalContributions.goalId, goal.id)).orderBy(desc(goalContributions.occurredAt)).all());
}

export type CreateGoalInput = { name: string; targetAmountPaise: number; deadline?: string; deadlineAt?: string; monthlyPacePaise?: number; notes?: string; priority?: number };

export async function createGoal(input: CreateGoalInput): Promise<string> {
  await seedDefaults();
  const name = input.name.trim();
  if (!name) throw new Error("Give this goal a name.");
  if (!Number.isInteger(input.targetAmountPaise) || input.targetAmountPaise <= 0) throw new Error("Goal target must be a positive amount.");
  const deadline = input.deadline ? validateDateKey(input.deadline) : "";
  const deadlineAt = input.deadlineAt ? validateLocalDateTime(input.deadlineAt) : deadline ? `${deadline}T23:59:59.000` : null;
  const goalId = id("goal");
  if (input.monthlyPacePaise !== undefined && (!Number.isInteger(input.monthlyPacePaise) || input.monthlyPacePaise <= 0)) throw new Error("Monthly pace must be a positive amount.");
  db.insert(goals).values({ id: goalId, name, targetAmountPaise: input.targetAmountPaise, deadline, deadlineAt, monthlyPacePaise: input.monthlyPacePaise ?? null, notes: input.notes?.trim() || null, priority: input.priority ?? 0, icon: "◎", color: "#3D7EFF", status: "active", createdAt: now() }).run();
  return goalId;
}

export async function updateGoal(goalId: string, input: { name: string; targetAmountPaise: number; deadline?: string; deadlineAt?: string; monthlyPacePaise?: number; notes?: string; priority?: number }): Promise<void> {
  await seedDefaults();
  const name = input.name.trim();
  if (!name) throw new Error("Give this goal a name.");
  if (!Number.isInteger(input.targetAmountPaise) || input.targetAmountPaise <= 0) throw new Error("Goal target must be a positive amount.");
  const deadline = input.deadline ? validateDateKey(input.deadline) : "";
  const deadlineAt = input.deadlineAt ? validateLocalDateTime(input.deadlineAt) : deadline ? `${deadline}T23:59:59.000` : null;
  if (!db.select().from(goals).where(eq(goals.id, goalId)).limit(1).all()[0]) throw new Error("Goal not found.");
  if (input.monthlyPacePaise !== undefined && input.monthlyPacePaise !== null && (!Number.isInteger(input.monthlyPacePaise) || input.monthlyPacePaise <= 0)) throw new Error("Monthly pace must be a positive amount.");
  db.update(goals).set({ name, targetAmountPaise: input.targetAmountPaise, deadline, deadlineAt, monthlyPacePaise: input.monthlyPacePaise ?? null, notes: input.notes?.trim() || null, priority: input.priority ?? 0 }).where(eq(goals.id, goalId)).run();
}

export type AddContributionInput = { goalId: string; amountPaise: number; date: string; occurredAt?: string; note?: string };

export type AddGoalFundingInput = AddContributionInput & { sourceAccountId: string; allocationId?: string | null };

export async function addGoalFunding(input: AddGoalFundingInput): Promise<void> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new Error("Contribution must be a positive amount.");
  await seedDefaults();
  const goal = db.select().from(goals).where(eq(goals.id, input.goalId)).limit(1).all()[0];
  if (!goal || goal.status !== "active") throw new Error("Choose an active goal.");
  const source = db.select().from(accounts).where(eq(accounts.id, input.sourceAccountId)).limit(1).all()[0];
  const destination = db.select().from(accounts).where(eq(accounts.id, "account_goals")).limit(1).all()[0];
  if (!source || source.archived !== 0 || source.systemAccount !== 0) throw new Error("Choose an active source account.");
  if (!destination) throw new Error("The Goals account is not available yet.");
  const date = validateDateKey(input.date);
  const occurredAt = input.occurredAt ? validateLocalDateTime(input.occurredAt) : `${date}T12:00:00.000`;
  const transferGroupId = id("goal_transfer");
  const sourceTransactionId = id("txn");
  const destinationTransactionId = id("txn");
  const contributionId = id("contribution");
  const note = input.note?.trim() || null;
  sqlite.withTransactionSync(() => {
    db.insert(transactions).values({ id: sourceTransactionId, type: "goal_contribution", direction: "out", amountPaise: input.amountPaise, accountId: source.id, relatedAccountId: destination.id, goalId: goal.id, transferGroupId, allocationId: input.allocationId ?? null, date, occurredAt, merchant: `Goal: ${goal.name}`, note, createdAt: now() }).run();
    db.insert(transactions).values({ id: destinationTransactionId, type: "goal_contribution", direction: "in", amountPaise: input.amountPaise, accountId: destination.id, relatedAccountId: source.id, goalId: goal.id, transferGroupId, allocationId: input.allocationId ?? null, date, occurredAt, merchant: `Goal: ${goal.name}`, note, createdAt: now() }).run();
    db.insert(goalContributions).values({ id: contributionId, goalId: goal.id, amountPaise: input.amountPaise, date, occurredAt, note, transactionId: sourceTransactionId, sourceAccountId: source.id, createdAt: now() }).run();
  });
}

export async function completeGoal(goalId: string): Promise<void> {
  await seedDefaults();
  const goal = db.select().from(goals).where(eq(goals.id, goalId)).limit(1).all()[0];
  if (!goal || goal.status !== "active") throw new Error("Choose an active goal.");
  const amountPaise = db.select().from(goalContributions).where(eq(goalContributions.goalId, goalId)).all().reduce((sum, item) => sum + item.amountPaise, 0);
  if (amountPaise <= 0) throw new Error("Fund this goal before completing it.");
  const occurredAt = new Date().toISOString();
  sqlite.withTransactionSync(() => {
    db.update(goals).set({ status: "completed", completionTransferGroupId: null }).where(eq(goals.id, goalId)).run();
  });
}

export async function reopenGoal(goalId: string): Promise<void> {
  void goalId;
  throw new Error("Reopening completed goals is disabled.");
}

export async function addGoalContribution(input: AddContributionInput): Promise<void> {
  await seedDefaults();
  if (!db.select().from(goals).where(eq(goals.id, input.goalId)).limit(1).all()[0]) throw new Error("Goal not found.");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new Error("Contribution must be a positive amount.");
  const date = validateDateKey(input.date);
  const occurredAt = input.occurredAt ? validateLocalDateTime(input.occurredAt) : `${date}T12:00:00.000`;
  db.insert(goalContributions).values({ id: id("contribution"), goalId: input.goalId, amountPaise: input.amountPaise, date, occurredAt, note: input.note?.trim() || undefined, createdAt: now() }).run();
}

export async function archiveGoal(goalId: string): Promise<void> {
  await initializeDatabase();
  db.update(goals).set({ status: "archived" }).where(eq(goals.id, goalId)).run();
}

export async function deleteGoal(goalId: string): Promise<void> {
  await archiveGoal(goalId);
}

export function parseGoalAmount(value: string): number { return parseRupeesToPaise(value); }
