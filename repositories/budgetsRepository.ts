import { eq } from "drizzle-orm";
import { db, initializeDatabase } from "@/database/client";
import { budgets } from "@/database/schema";
import { todayLocalDateKey } from "@/domain/dates";
import { computeBudgetPulse, type BudgetPulseItem } from "@/domain/budgets";
import { parseRupeesToPaise } from "@/domain/money";
import { listCategories, listTransactions, seedDefaults } from "@/repositories/financeRepository";

export type BudgetPulse = BudgetPulseItem;

function validateMonth(month: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Use the month format YYYY-MM.");
  return month;
}

export function parseBudgetAmount(value: string): number {
  return parseRupeesToPaise(value);
}

export async function upsertBudget(input: {
  month: string;
  categoryId?: string | null;
  limitPaise: number;
}): Promise<void> {
  await initializeDatabase();
  await seedDefaults();
  const month = validateMonth(input.month);
  if (!Number.isInteger(input.limitPaise) || input.limitPaise <= 0) {
    throw new Error("Enter a positive budget limit.");
  }
  const categoryId = input.categoryId ?? null;
  const existing = db
    .select()
    .from(budgets)
    .where(eq(budgets.month, month))
    .all()
    .find((item) => (item.categoryId ?? null) === categoryId);

  if (existing) {
    db.update(budgets)
      .set({ limitPaise: input.limitPaise })
      .where(eq(budgets.id, existing.id))
      .run();
    return;
  }

  db.insert(budgets)
    .values({
      id: `budget-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      month,
      categoryId,
      limitPaise: input.limitPaise,
      createdAt: new Date().toISOString(),
    })
    .run();
}

export async function deleteBudget(budgetId: string): Promise<void> {
  await initializeDatabase();
  db.delete(budgets).where(eq(budgets.id, budgetId)).run();
}

export async function getBudgetPulse(
  month = todayLocalDateKey().slice(0, 7),
): Promise<BudgetPulse[]> {
  await initializeDatabase();
  await seedDefaults();
  const validMonth = validateMonth(month);
  const [budgetRows, transactionRows, categoryRows] = await Promise.all([
    Promise.resolve(db.select().from(budgets).where(eq(budgets.month, validMonth)).all()),
    listTransactions(),
    listCategories("expense", true),
  ]);

  return computeBudgetPulse(validMonth, budgetRows, transactionRows, categoryRows);
}
