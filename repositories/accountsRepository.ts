import { eq } from "drizzle-orm";
import { db } from "@/database/client";
import { goalContributions, goals, transactions, type Account } from "@/database/schema";
import { todayLocalDateTimeKey, validateLocalDateTime } from "@/domain/dates";
import { formatINR } from "@/domain/money";
import { seedDefaults, listAccounts, listTransactions } from "@/repositories/financeRepository";

export type AccountBalance = Account & { balancePaise: number; reservedGoalPaise: number; availableBalancePaise: number };

function balanceFor(account: Account, transactionRows: Awaited<ReturnType<typeof listTransactions>>): number {
  return account.openingBalancePaise + transactionRows.filter((item) => item.accountId === account.id).reduce((sum, item) => sum + (item.type === "goal_contribution" ? 0 : item.direction === "out" ? -item.amountPaise : item.amountPaise), 0);
}

export async function listAccountBalances(includeArchived = false): Promise<AccountBalance[]> {
  const [accountRows, transactionRows] = await Promise.all([listAccounts(includeArchived), listTransactions()]);
  const activeGoalIds = new Set(db.select({ id: goals.id, status: goals.status }).from(goals).all().filter((goal) => goal.status === "active").map((goal) => goal.id));
  const reservations = db.select().from(goalContributions).all().filter((item) => activeGoalIds.has(item.goalId)).reduce((map, item) => {
    const sourceAccountId = item.sourceAccountId ?? transactionRows.find((transaction) => transaction.id === item.transactionId && transaction.direction === "out")?.accountId;
    if (sourceAccountId) map.set(sourceAccountId, (map.get(sourceAccountId) ?? 0) + item.amountPaise);
    return map;
  }, new Map<string, number>());
  return accountRows.map((account) => { const balancePaise = balanceFor(account, transactionRows); const reservedGoalPaise = account.systemAccount === 0 ? reservations.get(account.id) ?? 0 : 0; return { ...account, balancePaise, reservedGoalPaise, availableBalancePaise: balancePaise - reservedGoalPaise }; });
}

export async function getAccountBalance(accountId: string): Promise<AccountBalance | undefined> {
  const rows = await listAccountBalances(true);
  return rows.find((account) => account.id === accountId);
}

export async function adjustAccountBalance(input: { accountId: string; targetBalancePaise: number; occurredAt?: string; note?: string }): Promise<void> {
  await seedDefaults();
  if (!Number.isInteger(input.targetBalancePaise)) throw new Error("Enter a whole-rupee balance.");
  const account = await getAccountBalance(input.accountId);
  if (!account || account.archived === 1) throw new Error("Choose an active account.");
  const differencePaise = input.targetBalancePaise - account.balancePaise;
  if (differencePaise === 0) throw new Error("The account already has this balance.");
  const occurredAt = validateLocalDateTime(input.occurredAt ?? todayLocalDateTimeKey());
  db.insert(transactions).values({ id: `balance_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, type: "balance_adjustment", direction: differencePaise > 0 ? "in" : "out", amountPaise: Math.abs(differencePaise), accountId: input.accountId, categoryId: null, relatedAccountId: null, transferGroupId: null, date: occurredAt.slice(0, 10), occurredAt, merchant: "Balance adjustment", note: input.note?.trim() || `Account balance changed from ${formatINR(account.balancePaise)} to ${formatINR(input.targetBalancePaise)}.`, createdAt: new Date().toISOString() }).run();
}
