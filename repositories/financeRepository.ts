import { eq } from "drizzle-orm";
import { db, initializeDatabase, sqlite } from "@/database/client";
import { accounts, categories, goalContributions, goals, importMarkers, transactions, type Account, type Category, type Transaction } from "@/database/schema";
import { directionFor, type Direction, type TransactionType } from "@/domain/transactions";
import { validateLocalDateTime } from "@/domain/dates";
import { legacyMoneyManagerTransactions } from "@/data/legacyMoneyManager";
import { calculateSavingsTotal } from "@/domain/savings";
import { calculateSpendableTotal } from "@/domain/spendable";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

function localOccurredAt(date: string): string {
  const value = new Date();
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date}T${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}.${String(value.getMilliseconds()).padStart(3, "0")}`;
}

async function ensureDefaults() {
  await initializeDatabase();
  const goalsAccount = db.select().from(accounts).where(eq(accounts.id, "account_goals")).limit(1).all();
  if (goalsAccount.length === 0) {
    db.insert(accounts).values({ id: "account_goals", name: "Goals", type: "system_goals", isSavings: 0, isSpending: 0, systemAccount: 1, sortOrder: 0, openingBalancePaise: 0, archived: 0, createdAt: now() }).run();
  }
}

function legacySlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "uncategorized";
}

function legacyHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function ensureLegacyAccount(name: string): string {
  const existing = db.select().from(accounts).where(eq(accounts.name, name)).limit(1).all()[0];
  if (existing) {
    if (existing.archived) db.update(accounts).set({ archived: 0 }).where(eq(accounts.id, existing.id)).run();
    return existing.id;
  }
  const accountId = `account_legacy_${legacySlug(name)}`;
  db.insert(accounts).values({ id: accountId, name, type: name === "Cash" ? "cash" : "other", isSavings: 0, isSpending: 1, systemAccount: 0, sortOrder: db.select().from(accounts).all().length, openingBalancePaise: 0, archived: 0, createdAt: now() }).run();
  return accountId;
}

function ensureLegacyCategory(name: string, kind: "expense" | "income"): string {
  const existing = db.select().from(categories).where(eq(categories.name, name)).limit(1).all()[0];
  if (existing) return existing.id;
  // The slug alone is not unique: emoji-prefixed categories such as Food and Transport can collapse to the same slug.
  const categoryId = `category_legacy_${legacySlug(name)}_${legacyHash(name)}`;
  db.insert(categories).values({ id: categoryId, name, kind, icon: null, archived: 0, createdAt: now() }).run();
  return categoryId;
}

function importLegacyMoneyManagerData() {
  const markerKey = "money_manager_18_08_2026";
  if (db.select().from(importMarkers).where(eq(importMarkers.key, markerKey)).limit(1).all().length > 0) return;
  const accountIds = new Map<string, string>();
  for (const row of legacyMoneyManagerTransactions) {
    if (!accountIds.has(row.sourceAccount)) accountIds.set(row.sourceAccount, ensureLegacyAccount(row.sourceAccount));
    if (row.type === "transfer" && row.destinationAccount && !accountIds.has(row.destinationAccount)) accountIds.set(row.destinationAccount, ensureLegacyAccount(row.destinationAccount));
  }
  db.update(accounts).set({ archived: 1 }).where(eq(accounts.id, "account_hdfc")).run();
  sqlite.withTransactionSync(() => {
    legacyMoneyManagerTransactions.forEach((row, index) => {
      const sourceAccountId = accountIds.get(row.sourceAccount);
      if (!sourceAccountId) throw new Error(`Missing imported account: ${row.sourceAccount}`);
      if (row.type === "transfer") {
        const destinationAccountId = row.destinationAccount ? accountIds.get(row.destinationAccount) : undefined;
        if (!destinationAccountId) throw new Error(`Missing transfer destination: ${row.destinationAccount ?? ""}`);
        const transferGroupId = `legacy_transfer_${index + 1}`;
        db.insert(transactions).values({ id: `legacy_txn_${index + 1}_out`, type: "transfer", direction: "out", amountPaise: row.amountPaise, accountId: sourceAccountId, relatedAccountId: destinationAccountId, transferGroupId, date: row.date, occurredAt: row.occurredAt, note: row.note, createdAt: row.occurredAt }).run();
        db.insert(transactions).values({ id: `legacy_txn_${index + 1}_in`, type: "transfer", direction: "in", amountPaise: row.amountPaise, accountId: destinationAccountId, relatedAccountId: sourceAccountId, transferGroupId, date: row.date, occurredAt: row.occurredAt, note: row.note, createdAt: row.occurredAt }).run();
      } else {
        const isBalanceAdjustment = row.category === "Modified Bal.";
        const categoryId = isBalanceAdjustment ? undefined : ensureLegacyCategory(row.category, row.type);
        const importedType = isBalanceAdjustment ? "balance_adjustment" : row.type;
        db.insert(transactions).values({ id: `legacy_txn_${index + 1}`, type: importedType, direction: row.type === "expense" ? "out" : "in", amountPaise: row.amountPaise, accountId: sourceAccountId, categoryId, date: row.date, occurredAt: row.occurredAt, note: row.note, createdAt: row.occurredAt }).run();
      }
    });
    db.insert(importMarkers).values({ key: markerKey, importedAt: now() }).run();
  });
}

export async function seedDefaults() {
  await ensureDefaults();
}

export async function listAccounts(includeArchived = false): Promise<Account[]> { await seedDefaults(); const rows = includeArchived ? db.select().from(accounts).all() : db.select().from(accounts).where(eq(accounts.archived, 0)).all(); return rows.filter((account) => account.systemAccount === 0).sort((a, b) => a.archived - b.archived || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)); }
export async function listCategories(kind?: "expense" | "income", includeArchived = false): Promise<Category[]> { await seedDefaults(); const rows = kind ? db.select().from(categories).where(eq(categories.kind, kind)).all() : db.select().from(categories).all(); return rows.filter((category) => category.name !== "Modified Bal." && (includeArchived || category.archived === 0)); }

function assertName(name: string, label: string): string { const value = name.trim(); if (!value) throw new Error(`${label} name is required.`); return value; }
function assertUniqueName(name: string, existing: Array<{ id: string; name: string }>, idToIgnore?: string): void { if (existing.some((item) => item.id !== idToIgnore && item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("An item with this name already exists."); }

export async function createAccount(input: { name: string; type: string; isSavings?: boolean; isSpending?: boolean; openingBalancePaise?: number }): Promise<string> {
  await seedDefaults();
  const name = assertName(input.name, "Account");
  const type = assertName(input.type, "Account type");
  const existing = db.select().from(accounts).all(); assertUniqueName(name, existing);
  if (!Number.isInteger(input.openingBalancePaise ?? 0)) throw new Error("Opening balance must be a whole-paise amount.");
  const accountId = id("account");
  db.insert(accounts).values({ id: accountId, name, type, isSavings: input.isSavings ? 1 : 0, isSpending: input.isSavings ? 0 : input.isSpending ? 1 : 0, systemAccount: 0, sortOrder: db.select().from(accounts).all().length, openingBalancePaise: input.openingBalancePaise ?? 0, archived: 0, createdAt: now() }).run();
  return accountId;
}

export async function updateAccount(accountId: string, input: { name: string; type: string; isSavings: boolean; isSpending: boolean }): Promise<void> {
  await seedDefaults();
  const name = assertName(input.name, "Account"); const type = assertName(input.type, "Account type");
  const existing = db.select().from(accounts).all(); assertUniqueName(name, existing, accountId);
  if (!db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1).all()[0]) throw new Error("Account not found.");
  db.update(accounts).set({ name, type, isSavings: input.isSavings ? 1 : 0, isSpending: input.isSavings ? 0 : input.isSpending ? 1 : 0 }).where(eq(accounts.id, accountId)).run();
}

export async function archiveAccount(accountId: string): Promise<void> { await initializeDatabase(); db.update(accounts).set({ archived: 1 }).where(eq(accounts.id, accountId)).run(); }

export async function reorderAccounts(orderedAccountIds: string[]): Promise<void> {
  await seedDefaults();
  const visibleAccounts = db.select().from(accounts).all().filter((account) => account.systemAccount === 0);
  const validIds = new Set(visibleAccounts.map((account) => account.id));
  if (orderedAccountIds.some((accountId) => !validIds.has(accountId))) throw new Error("Cannot reorder an unknown account.");
  orderedAccountIds.forEach((accountId, index) => db.update(accounts).set({ sortOrder: index }).where(eq(accounts.id, accountId)).run());
}

export async function createCategory(input: { name: string; kind: "expense" | "income"; icon?: string }): Promise<string> {
  await seedDefaults(); const name = assertName(input.name, "Category"); const existing = db.select().from(categories).all(); assertUniqueName(name, existing);
  const categoryId = id("category"); db.insert(categories).values({ id: categoryId, name, kind: input.kind, icon: input.icon?.trim() || null, archived: 0, createdAt: now() }).run(); return categoryId;
}

export async function updateCategory(categoryId: string, input: { name: string; kind: "expense" | "income"; icon?: string }): Promise<void> {
  await seedDefaults(); const name = assertName(input.name, "Category"); const existing = db.select().from(categories).all(); assertUniqueName(name, existing, categoryId);
  if (!db.select().from(categories).where(eq(categories.id, categoryId)).limit(1).all()[0]) throw new Error("Category not found.");
  db.update(categories).set({ name, kind: input.kind, icon: input.icon?.trim() || null }).where(eq(categories.id, categoryId)).run();
}

export async function archiveCategory(categoryId: string): Promise<void> { await initializeDatabase(); db.update(categories).set({ archived: 1 }).where(eq(categories.id, categoryId)).run(); }
export async function listTransactions(accountId?: string): Promise<Transaction[]> {
  await seedDefaults();
  const rows = accountId ? db.select().from(transactions).where(eq(transactions.accountId, accountId)).all() : db.select().from(transactions).all();
  return rows.sort((a, b) => (b.occurredAt ?? `${b.date}T00:00:00`).localeCompare(a.occurredAt ?? `${a.date}T00:00:00`));
}

export type AddTransactionInput = { type: TransactionType; amountPaise: number; accountId: string; relatedAccountId?: string | null; categoryId?: string | null; goalId?: string | null; allocationId?: string | null; date: string; occurredAt?: string; merchant?: string; note?: string; direction?: Direction };

export async function addTransaction(input: AddTransactionInput): Promise<void> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new Error("Amount must be a positive integer number of paise.");
  await seedDefaults();
  const occurredAt = input.occurredAt ?? localOccurredAt(input.date);
  if (input.type === "transfer" || input.type === "goal_contribution") throw new Error("Use the paired transaction flow for this entry.");
  if (!db.select().from(accounts).where(eq(accounts.id, input.accountId)).all().find((account) => account.archived === 0 && account.systemAccount === 0)) throw new Error("Choose an active account.");
  db.insert(transactions).values({ id: id("txn"), type: input.type, direction: input.direction ?? directionFor(input.type), amountPaise: input.amountPaise, accountId: input.accountId, categoryId: input.categoryId ?? null, allocationId: input.allocationId ?? null, date: input.date, occurredAt, merchant: input.merchant?.trim() || null, note: input.note?.trim() || null, createdAt: now() }).run();
}

export async function addTransfer(sourceAccountId: string, destinationAccountId: string, amountPaise: number, date: string, note?: string, occurredAt?: string, allocationId?: string | null): Promise<void> {
  if (sourceAccountId === destinationAccountId) throw new Error("Choose two different accounts for a transfer.");
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error("Amount must be a positive integer number of paise.");
  await seedDefaults();
  const transferGroupId = id("transfer");
  const transferOccurredAt = occurredAt ?? localOccurredAt(date);
  const activeAccounts = db.select().from(accounts).all().filter((account) => account.archived === 0 && account.systemAccount === 0).map((account) => account.id);
  if (!activeAccounts.includes(sourceAccountId) || !activeAccounts.includes(destinationAccountId)) throw new Error("Choose active accounts.");
  sqlite.withTransactionSync(() => {
    db.insert(transactions).values({ id: id("txn"), type: "transfer", direction: directionFor("transfer", "source"), amountPaise, accountId: sourceAccountId, relatedAccountId: destinationAccountId, transferGroupId, allocationId: allocationId ?? null, date, occurredAt: transferOccurredAt, note: note?.trim() || null, createdAt: now() }).run();
    db.insert(transactions).values({ id: id("txn"), type: "transfer", direction: directionFor("transfer", "destination"), amountPaise, accountId: destinationAccountId, relatedAccountId: sourceAccountId, transferGroupId, allocationId: allocationId ?? null, date, occurredAt: transferOccurredAt, note: note?.trim() || null, createdAt: now() }).run();
  });
}

export async function getTransaction(transactionId: string): Promise<Transaction | undefined> { await seedDefaults(); return db.select().from(transactions).where(eq(transactions.id, transactionId)).limit(1).all()[0]; }

export async function updateTransaction(transactionId: string, input: AddTransactionInput): Promise<void> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new Error("Amount must be a positive integer number of paise.");
  await seedDefaults();
  const existing = await getTransaction(transactionId);
  if (!existing) throw new Error("Transaction not found.");
  const occurredAt = validateLocalDateTime(input.occurredAt ?? `${input.date}T12:00:00.000`);
  const date = occurredAt.slice(0, 10);
  if (existing.transferGroupId) {
    if ((input.type !== "transfer" && input.type !== "goal_contribution") || !input.relatedAccountId) throw new Error("This paired transaction must keep its destination account.");
    const destinationAccountId = input.relatedAccountId;
    if (input.accountId === destinationAccountId) throw new Error("Choose two different accounts for a transfer.");
    const activeAccounts = db.select().from(accounts).all().filter((account) => account.archived === 0 && account.systemAccount === 0).map((account) => account.id);
    if (!activeAccounts.includes(input.accountId) || (input.type === "transfer" && !activeAccounts.includes(destinationAccountId)) || (input.type === "goal_contribution" && destinationAccountId !== "account_goals")) throw new Error("Choose active accounts.");
    sqlite.withTransactionSync(() => {
      db.update(transactions).set({ type: input.type, direction: input.type === "goal_contribution" ? "out" : existing.direction, amountPaise: input.amountPaise, accountId: input.accountId, relatedAccountId: destinationAccountId, goalId: input.goalId ?? existing.goalId, allocationId: input.allocationId ?? existing.allocationId, date, occurredAt, note: input.note?.trim() || null }).where(eq(transactions.id, existing.id)).run();
      const pair = db.select().from(transactions).where(eq(transactions.transferGroupId, existing.transferGroupId!)).all().find((item) => item.id !== existing.id);
      if (pair) db.update(transactions).set({ type: input.type, direction: input.type === "goal_contribution" ? "in" : pair.direction, amountPaise: input.amountPaise, accountId: destinationAccountId, relatedAccountId: input.accountId, goalId: input.goalId ?? existing.goalId, allocationId: input.allocationId ?? existing.allocationId, date, occurredAt, note: input.note?.trim() || null }).where(eq(transactions.id, pair.id)).run();
      if (input.type === "goal_contribution") db.update(goalContributions).set({ goalId: input.goalId ?? existing.goalId!, amountPaise: input.amountPaise, date, occurredAt, note: input.note?.trim() || null, sourceAccountId: input.accountId }).where(eq(goalContributions.transactionId, existing.id)).run();
    });
    return;
  }
  if (input.type === "transfer" || input.type === "goal_contribution") throw new Error("Use the paired transaction flow to create this entry.");
  if (!db.select().from(accounts).all().find((account) => account.id === input.accountId && account.archived === 0 && account.systemAccount === 0)) throw new Error("Choose an active account.");
  db.update(transactions).set({ type: input.type, direction: input.direction ?? directionFor(input.type), amountPaise: input.amountPaise, accountId: input.accountId, categoryId: input.categoryId ?? null, allocationId: input.allocationId ?? null, date, occurredAt, merchant: input.merchant?.trim() || null, note: input.note?.trim() || null }).where(eq(transactions.id, transactionId)).run();
}

export async function deleteTransaction(transactionId: string): Promise<void> {
  await initializeDatabase();
  const transaction = db.select().from(transactions).where(eq(transactions.id, transactionId)).limit(1).all()[0];
  if (!transaction) return;
  await sqlite.runAsync("UPDATE recurring_occurrences SET transaction_id = NULL WHERE transaction_id = ?", transactionId);
  if (transaction.type === "goal_contribution") db.delete(goalContributions).where(eq(goalContributions.transactionId, transactionId)).run();
  if (transaction.transferGroupId) db.delete(transactions).where(eq(transactions.transferGroupId, transaction.transferGroupId)).run();
  else db.delete(transactions).where(eq(transactions.id, transactionId)).run();
}

export function transactionFilter(transaction: Transaction, type?: TransactionType): boolean { return type ? transaction.type === type : true; }

export type DashboardSummary = {
  month: string;
  netWorthPaise: number;
  cashPaise: number;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
  savingsBalancePaise: number;
  spendableBalancePaise: number;
  goalSavedPaise: number;
  savingsRate: number;
  spendingByCategory: Array<{ categoryId: string | null; name: string; amountPaise: number }>;
  recentTransactions: Transaction[];
  trend: Array<{ month: string; incomePaise: number; expensePaise: number; savingsPaise: number }>;
};

export type DashboardFilter = { accountId?: string; accountGroup?: "all" | "spending" | "savings" | "untagged" };

export async function getDashboardSummary(month: string, filter: DashboardFilter = {}): Promise<DashboardSummary> {
  const [accountList, transactionList, categoryList] = await Promise.all([listAccounts(), listTransactions(), listCategories()]);
  const allActiveAccounts = db.select().from(accounts).where(eq(accounts.archived, 0)).all();
  const matchesAccount = (account: Account) => !filter.accountId || account.id === filter.accountId;
  const matchesGroup = (account: Account) => filter.accountGroup === "spending" ? account.isSpending === 1 : filter.accountGroup === "savings" ? account.isSavings === 1 : filter.accountGroup === "untagged" ? account.isSpending === 0 && account.isSavings === 0 : true;
  const visibleAccountIds = new Set(accountList.filter((account) => matchesAccount(account) && matchesGroup(account)).map((account) => account.id));
  const scopedTransactions = transactionList.filter((item) => visibleAccountIds.has(item.accountId));
  const scopedAccounts = allActiveAccounts.filter((account) => account.systemAccount === 0 && visibleAccountIds.has(account.id));
  const activeGoalIds = new Set(db.select({ id: goals.id }).from(goals).where(eq(goals.status, "active")).all().map((goal) => goal.id));
  const activeContributions = db.select().from(goalContributions).all().filter((item) => activeGoalIds.has(item.goalId));
  const goalSavedPaise = filter.accountId || filter.accountGroup && filter.accountGroup !== "all" ? 0 : activeContributions.reduce((sum, item) => sum + item.amountPaise, 0);
  const monthTransactions = scopedTransactions.filter((item) => item.date.slice(0, 7) === month);
  const incomePaise = monthTransactions.filter((item) => item.type === "income" || item.type === "refund").reduce((sum, item) => sum + item.amountPaise, 0);
  const expensePaise = monthTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amountPaise, 0);
  const spending = new Map<string | null, number>();
  for (const item of monthTransactions.filter((candidate) => candidate.type === "expense")) spending.set(item.categoryId, (spending.get(item.categoryId) ?? 0) + item.amountPaise);
  const categoryNames = new Map(categoryList.map((category) => [category.id, category.name]));
  const spendingByCategory = [...spending.entries()].sort((a, b) => b[1] - a[1]).map(([categoryId, amountPaise]) => ({ categoryId, amountPaise, name: categoryId ? categoryNames.get(categoryId) ?? "Uncategorized" : "Uncategorized" }));
  const netWorthPaise = scopedAccounts.reduce((total, account) => total + account.openingBalancePaise + scopedTransactions.filter((item) => item.accountId === account.id).reduce((sum, item) => sum + (item.type === "goal_contribution" ? 0 : item.direction === "out" ? -item.amountPaise : item.amountPaise), 0), 0);
  const savingsAccountInputs = accountList.filter((account) => visibleAccountIds.has(account.id)).map((account) => ({ id: account.id, isSavings: account.isSavings, openingBalancePaise: account.openingBalancePaise }));
  const savingsLedger = scopedTransactions.map((item) => ({ accountId: item.accountId, amountPaise: item.amountPaise, direction: item.direction as "in" | "out", type: item.type }));
  const savingsBalancePaise = calculateSavingsTotal(savingsAccountInputs, savingsLedger, 0);
  const reservationsByAccount = activeContributions.reduce((map, item) => {
    const sourceAccountId = item.sourceAccountId ?? transactionList.find((transaction) => transaction.id === item.transactionId && transaction.direction === "out")?.accountId;
    if (sourceAccountId) map.set(sourceAccountId, (map.get(sourceAccountId) ?? 0) + item.amountPaise);
    return map;
  }, new Map<string, number>());
  const spendableBalancePaise = calculateSpendableTotal(accountList.filter((account) => visibleAccountIds.has(account.id)).map((account) => ({ id: account.id, isSpending: account.isSpending, openingBalancePaise: account.openingBalancePaise, reservedGoalPaise: reservationsByAccount.get(account.id) ?? 0 })), scopedTransactions.map((item) => ({ accountId: item.accountId, amountPaise: item.amountPaise, direction: item.direction as "in" | "out", type: item.type })));
  const totalSavingsPaise = calculateSavingsTotal(savingsAccountInputs, savingsLedger, goalSavedPaise);
  const trend = Array.from({ length: 6 }, (_, index) => shiftMonthKey(month, index - 5)).map((trendMonth) => {
    const trendItems = scopedTransactions.filter((item) => item.date.slice(0, 7) === trendMonth);
    const trendIncome = trendItems.filter((item) => item.type === "income" || item.type === "refund").reduce((sum, item) => sum + item.amountPaise, 0);
    const trendExpense = trendItems.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amountPaise, 0);
    return { month: trendMonth, incomePaise: trendIncome, expensePaise: trendExpense, savingsPaise: trendIncome - trendExpense };
  });
  return { month, netWorthPaise, cashPaise: netWorthPaise, incomePaise, expensePaise, savingsPaise: incomePaise - expensePaise, savingsBalancePaise: totalSavingsPaise, spendableBalancePaise, goalSavedPaise, savingsRate: incomePaise > 0 ? (incomePaise - expensePaise) / incomePaise : 0, spendingByCategory, recentTransactions: [...scopedTransactions].sort((a, b) => (b.occurredAt ?? b.date).localeCompare(a.occurredAt ?? a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 5), trend };
}

function shiftMonthKey(month: string, offset: number): string {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + offset);
  return date.toISOString().slice(0, 7);
}
